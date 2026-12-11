/**
 * New notifications as SparkDock toasts above the dock (instead of the Windows pop-up). Runs
 * from src/widgets/system/background.ts while "Show above the dock" is on; it then keeps the
 * notifications topic alive (one read every 3 s) even when no Notifications tile is shown.
 */
import { call, on } from "../../../core/backend";
import { getStored, setStored, subscribeKey } from "../../../core/store";
import { notify } from "../../../automations";
import { appKey, isWhatsApp, openNotification, type NotificationList } from "./types";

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

function listen(): () => void {
  let seen: Set<number> | null = null;
  const startedAt = Date.now();
  return on<NotificationList>("system", "notifications", (list) => {
    if (!list || list.access !== "allowed") return;
    const ids = new Set(list.items.map((n) => n.id));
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
    for (const n of fresh.slice(0, MAX_PER_BATCH).reverse()) {
      notify({
        kind: "automation",
        source: n.appName,
        title: n.title || n.appName,
        body: n.body || undefined,
        image: n.image ?? undefined,
        logo: list.icons[appKey(n)],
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
