import { call } from "../../../core/backend";
import { siSteam, siWhatsapp } from "simple-icons";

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
      g = { key, appName: n.appName, aumid: n.aumid, icon: notificationLogo(n, list.icons), items: [] };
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

/**
 * Screenshot tools (Snipping Tool's "copied to clipboard", ShareX, Greenshot...): kept in the
 * Notifications panel, but they never pop up a toast nor light a badge.
 */
export function isQuiet(n: { aumid: string; appName: string }): boolean {
  return /screensketch|snippingtool|sharex|greenshot|lightshot|snagit/i.test(n.aumid) || /snipping tool|ferramenta de recorte|sharex|greenshot|lightshot|snagit/i.test(n.appName);
}

/** Some notification that is not a quiet one: the bell shows its red dot. */
export function hasNotifications(list: NotificationList | undefined): boolean {
  return list?.access === "allowed" && list.items.some((n) => !isQuiet(n));
}

/** True for WhatsApp's notifications (they get Reply instead of Open). */
export function isWhatsApp(n: { aumid: string; appName: string }): boolean {
  return /whatsapp/i.test(n.aumid || n.appName);
}

function badge(path: string, background: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" rx="8" fill="${background}"/><path fill="white" d="${path}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const whatsapp = badge(siWhatsapp.path, "#20bd5a");
const steam = badge(siSteam.path, "#1b354d");

export function notificationLogo(n: NotificationItem, icons: NotificationList["icons"]) {
  if (isWhatsApp(n)) return whatsapp;
  return icons[appKey(n)] || (/^steam$/i.test(n.appName) ? steam : undefined);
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
