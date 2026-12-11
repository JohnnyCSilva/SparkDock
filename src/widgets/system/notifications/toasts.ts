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

let stop: (() => void) | null = null;

function listen(): () => void {
  let seen: Set<number> | null = null;
  const startedAt = Date.now();
  return on<NotificationList>("system", "notifications", (list) => {
    if (!list || list.access !== "allowed") return;
    const ids = new Set(list.items.map((n) => n.id));
    // The first read is what was already there: no toasts for it.
    if (seen === null) {
      seen = ids;
      return;
    }
    const fresh = list.items.filter((n) => !seen!.has(n.id) && n.at >= startedAt - 5000);
    seen = ids;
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
