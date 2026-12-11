import { call } from "../../../core/backend";

/** Mirrors `NotificationItem` in src-tauri/src/services/system/notifications.rs. */
export interface NotificationItem {
  id: number;
  appName: string;
  /** "" when Windows doesn't say which app it is. */
  aumid: string;
  title: string;
  body: string;
  /** Unix ms. */
  at: number;
  /** The toast's own picture (e.g. the WhatsApp contact's photo), as a data URL. */
  image?: string | null;
}

export interface NotificationList {
  access: "allowed" | "denied" | "unspecified" | "unavailable";
  message?: string | null;
  /** Newest first. */
  items: NotificationItem[];
  /** appKey -> logo data URL. */
  icons: Record<string, string>;
}

export interface NotificationGroup {
  key: string;
  appName: string;
  aumid: string;
  icon?: string;
  items: NotificationItem[];
}

/** Same key the Rust side uses for icons and per-app clearing. */
export function appKey(n: { aumid: string; appName: string }): string {
  return (n.aumid || n.appName).toLowerCase();
}

/** Groups by app, the app with the newest notification first. */
export function groupByApp(list: NotificationList): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>();
  for (const n of list.items) {
    const key = appKey(n);
    let g = groups.get(key);
    if (!g) {
      g = { key, appName: n.appName, aumid: n.aumid, icon: list.icons[key], items: [] };
      groups.set(key, g);
    }
    g.items.push(n);
  }
  return [...groups.values()];
}

interface WindowLite {
  hwnd: number;
  aumid?: string | null;
  appName: string;
}

/** True for WhatsApp's notifications (they get Reply instead of Open). */
export function isWhatsApp(n: { aumid: string; appName: string }): boolean {
  return /whatsapp/i.test(n.aumid || n.appName);
}

/**
 * Opens what the notification points at (that chat, that mail) like clicking it in Windows; apps
 * without a toast activator just come to the front.
 */
export async function openNotification(n: NotificationItem): Promise<void> {
  try {
    await call("system", "notifications_open", { id: n.id });
  } catch {
    await openApp(n);
  }
}

/** Brings the sending app to the front, or starts it when none of its windows is open. */
export async function openApp(g: { aumid: string; appName: string }): Promise<void> {
  const aumid = g.aumid.toLowerCase();
  const name = g.appName.toLowerCase();
  try {
    const wins = await call<WindowLite[]>("apps", "windows");
    const w = wins.find((x) => (aumid && x.aumid?.toLowerCase() === aumid) || x.appName.toLowerCase() === name);
    if (w) {
      await call("apps", "focus", { hwnd: w.hwnd });
      return;
    }
  } catch {
    // fall through to launching it
  }
  if (g.aumid) await call("apps", "launch", { target: `aumid:${g.aumid}` }).catch(() => {});
}

const now = Date.now();
export const SAMPLE_LIST: NotificationList = {
  access: "allowed",
  items: [
    { id: 1, appName: "WhatsApp", aumid: "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App", title: "Ana", body: "Did you get home ok?", at: now - 2 * 60_000 },
    { id: 2, appName: "Outlook", aumid: "Microsoft.OutlookForWindows_8wekyb3d8bbwe!Microsoft.OutlookforWindows", title: "Meeting at 3:00 PM", body: "Project review · Room 2", at: now - 14 * 60_000 },
    { id: 3, appName: "WhatsApp", aumid: "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App", title: "Team", body: "Rui: I sent the file", at: now - 35 * 60_000 },
    { id: 4, appName: "Spotify", aumid: "", title: "New playlist", body: "Your Daily Mix is ready", at: now - 3 * 3600_000 },
  ],
  icons: {},
};
