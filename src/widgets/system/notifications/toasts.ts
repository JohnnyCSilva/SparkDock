/**
 * New notifications as SparkDock toasts above the dock (instead of the Windows pop-up). Runs
 * from src/widgets/system/background.ts while "Show above the dock" is on; it then keeps the
 * notifications topic alive (one read every 3 s) even when no Notifications tile is shown.
 */
import { call, on } from "../../../core/backend";
import { isMainWindow } from "../../../core/windowLabel";
import { listenBluetooth } from "./bluetooth";
import { listenCharging } from "./charging";
import { getStored, setStored, subscribeKey } from "../../../core/store";
import { dismissKey, notify, updateAlertImage } from "../../../alerts";
import { isQuiet, isWhatsApp, notificationLogo, openNotification, type NotificationItem, type NotificationList } from "./types";

export const TOASTS_KEY = "system.notificationToasts";

export function toastsEnabled(): boolean {
  return getStored<boolean>(TOASTS_KEY, true);
}

export function setToastsEnabled(on: boolean): void {
  setStored(TOASTS_KEY, on);
}

/** Hide the Windows pop-up of app notifications (not system ones) while toasts are on. */
export const HIDE_POPUPS_KEY = "system.hideWindowPopups";

let bannersHidden: boolean | null = null;

/** Windows hides app banners only while SparkDock shows its own toasts instead. */
function applyBanners() {
  const hide = toastsEnabled() && getStored<boolean>(HIDE_POPUPS_KEY, false);
  if (hide === bannersHidden) return;
  bannersHidden = hide;
  call("system", "notifications_banners_set", { hide }).catch(() => {
    bannersHidden = null;
  });
}

/** At most this many toasts for one batch (a burst after waking the PC). */
const MAX_PER_BATCH = 2;

/** The newest notification time a toast was considered for (survives restarts). */
const LAST_AT_KEY = "system.notificationToastsLastAt";
/** After a start, notifications that came in during the last this-many ms still get a toast. */
const CATCH_UP_MS = 2 * 60_000;

let stop: (() => void) | null = null;

/** How long the sending app must stay in front before its notifications count as seen. */
const SEEN_AFTER_MS = 1500;

interface WindowLite {
  aumid?: string | null;
  appName: string;
  foreground: boolean;
}

/** Same app: by AUMID when both have one, else by name. */
function sameApp(n: NotificationItem, w: WindowLite): boolean {
  const a = n.aumid.toLowerCase();
  const b = (w.aumid ?? "").toLowerCase();
  if (a && b) return a === b;
  return n.appName.toLowerCase() === w.appName.toLowerCase();
}

/**
 * Opening the app that sent notifications: its toasts go at once, and once it has stayed in front
 * for a moment its notifications are cleared from the notification centre (so the panel and the
 * badges lose them too). Watches the open windows (event-driven) only while there are any.
 */
function watchForeground(latest: () => NotificationItem[]): { update: () => void; stop: () => void } {
  let off: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let front: WindowLite | null = null;
  let primed = false;
  const onWindows = (wins: WindowLite[]) => {
    const w = wins?.find((x) => x.foreground) ?? null;
    if (w && front && w.appName === front.appName && w.aumid === front.aumid) return;
    front = w;
    clearTimeout(timer);
    // Only switching to the app counts: one already in front when the watch starts (a new
    // message from another chat while you are in WhatsApp) keeps its toast.
    if (!primed) {
      primed = true;
      return;
    }
    if (!w) return;
    const mine = latest().filter((n) => sameApp(n, w) && !isQuiet(n));
    if (mine.length === 0) return;
    for (const n of mine) dismissKey(`notification:${n.id}`);
    timer = setTimeout(() => {
      const still = latest().filter((n) => sameApp(n, w));
      if (still.length === 0) return;
      const n = still[0];
      void call("system", "notifications_clear", { aumid: n.aumid || undefined, appName: n.aumid ? undefined : n.appName }).catch(() => {});
    }, SEEN_AFTER_MS);
  };
  const update = () => {
    const want = latest().length > 0;
    if (want && !off) off = on<WindowLite[]>("apps", "windows", onWindows);
    if (!want && off) {
      off();
      off = null;
      front = null;
      primed = false;
      clearTimeout(timer);
    }
  };
  return {
    update,
    stop: () => {
      off?.();
      off = null;
      clearTimeout(timer);
    },
  };
}

function listen(): () => void {
  const stopBluetooth = isMainWindow ? listenBluetooth() : undefined;
  const stopCharging = isMainWindow ? listenCharging() : undefined;
  let seen: Set<number> | null = null;
  let items: NotificationItem[] = [];
  const startedAt = Date.now();
  const foreground = watchForeground(() => items);
  const stopList = on<NotificationList>("system", "notifications", (list) => {
    if (!list || list.access !== "allowed") return;
    for (const n of list.items) {
      if (n.image && seen?.has(n.id) && items.some((prev) => prev.id === n.id && prev.at === n.at && !prev.image)) {
        updateAlertImage(`notification:${n.id}`, n.image);
      }
    }
    items = list.items;
    const ids = new Set(list.items.map((n) => n.id));
    // Gone from the notification centre (read in the app, opened, cleared): its toast goes too.
    if (seen) for (const id of seen) if (!ids.has(id)) dismissKey(`notification:${id}`);
    foreground.update();
    let fresh;
    if (seen === null) {
      // The first read is what was already there, except what came in while SparkDock was
      // starting (or restarting): newer than the last one seen and at most two minutes old.
      const lastAt = getStored<number>(LAST_AT_KEY, 0);
      fresh = list.items.filter((n) => n.at > lastAt && n.at >= startedAt - CATCH_UP_MS);
    } else {
      fresh = list.items.filter((n) => !seen!.has(n.id) && n.at >= startedAt - 5000);
    }
    seen = ids;
    const newest = Math.max(0, ...list.items.map((n) => n.at));
    if (newest > getStored<number>(LAST_AT_KEY, 0)) setStored(LAST_AT_KEY, newest);
    for (const n of fresh.filter((n) => !isQuiet(n)).slice(0, MAX_PER_BATCH).reverse()) {
      notify({
        kind: "system",
        source: n.appName,
        title: n.title || n.appName,
        body: n.body || undefined,
        image: n.image ?? undefined,
        logo: notificationLogo(n, list.icons),
        open: () => void openNotification(n),
        key: `notification:${n.id}`,
        actions: [
          // WhatsApp: Reply opens that chat, ready to type.
          { label: isWhatsApp(n) ? "Reply" : "Open", primary: true, run: () => void openNotification(n) },
          { label: "Clear", run: () => void call("system", "notifications_remove", { id: n.id }).catch(() => {}) },
        ],
      });
    }
  });
  return () => {
    stopList();
    stopBluetooth?.();
    stopCharging?.();
    foreground.stop();
  };
}

function apply() {
  const want = toastsEnabled();
  if (want && !stop) stop = listen();
  if (!want && stop) {
    stop();
    stop = null;
  }
}

let started = false;

export function startNotificationToasts(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  apply();
  applyBanners();
  subscribeKey(TOASTS_KEY, () => {
    apply();
    applyBanners();
  });
  subscribeKey(HIDE_POPUPS_KEY, applyBanners);
}
