/**
 * In-dock alerts (toasts). Anything can call `notify({...})`; during quiet hours alerts are held
 * and shown together when quiet hours end. The sound the user picked plays for the alert kinds
 * they chose (Settings > Automations).
 */
import { create } from "zustand";
import type { LucideIcon } from "lucide-react";
import { cancelScheduled, scheduleAt } from "./scheduler";
import { inQuietHours, quietEndsAt, useAutomations, type AlertKind } from "./settings";
import { playSound } from "./sounds";
import { useShell } from "../dock/shell";

export interface AlertAction {
  label: string;
  run: () => void;
  primary?: boolean;
}

export interface AlertInput {
  kind: AlertKind;
  title: string;
  body?: string;
  icon?: LucideIcon;
  /** Brief, single-line status above the dock. */
  compact?: "accent" | "good";
  actions?: AlertAction[];
  /** Stays until dismissed (a finished timer). Others go after a few seconds. */
  sticky?: boolean;
  /** An alert with the same key replaces the previous one. */
  key?: string;
  /** Never plays a sound. */
  silent?: boolean;
  /** An app's notification: shown as a plain rounded card with the app's name on top. */
  source?: string;
  /** With `source`: the sender's picture (e.g. a WhatsApp contact), as a URL. */
  image?: string;
  /** With `source`: the app's logo, as a URL. */
  logo?: string;
  /** With `source`: clicking the card runs this (opens the notification). */
  open?: () => void;
}

export interface Alert extends AlertInput {
  id: string;
  at: number;
  /** Dismissed: animating out, removed after `ALERT_EXIT_MS`. */
  leaving?: boolean;
}

interface AlertState {
  shown: Alert[];
  held: Alert[];
}

export const useAlerts = create<AlertState>()(() => ({ shown: [], held: [] }));

const MAX_SHOWN = 3;
/** App notifications on screen at once; a third pushes out the oldest. */
const MAX_APP_SHOWN = 2;
let seq = 0;

function sound(kind: AlertKind, silent?: boolean) {
  if (silent) return;
  const s = useAutomations.getState();
  if (s.sound === "none" || !s.soundFor[kind]) return;
  playSound(s.sound, s.volume);
}

function show(list: Alert[]) {
  useAlerts.setState((s) => {
    let shown = s.shown;
    for (const a of list) {
      shown = a.key ? shown.filter((x) => x.key !== a.key) : shown;
      shown = [...shown, a];
      if (a.source) {
        const apps = shown.filter((x) => x.source && !x.leaving);
        if (apps.length > MAX_APP_SHOWN) {
          const drop = new Set(apps.slice(0, apps.length - MAX_APP_SHOWN).map((x) => x.id));
          shown = shown.filter((x) => !drop.has(x.id));
        }
      }
    }
    // Toasts already animating out finish their exit and don't count towards the limit.
    const keep = new Set(shown.filter((x) => !x.leaving).slice(-MAX_SHOWN).map((x) => x.id));
    return { shown: shown.filter((x) => x.leaving || keep.has(x.id)) };
  });
}

/** Shows an alert now, or holds it during quiet hours. Returns its id. */
export function notify(input: AlertInput): string {
  const alert: Alert = { ...input, id: `a${Date.now().toString(36)}${(seq++).toString(36)}`, at: Date.now() };
  const quiet = useAutomations.getState().quiet;
  if (inQuietHours(quiet)) {
    // A transient device status would be misleading hours later.
    if (alert.compact) return alert.id;
    useAlerts.setState((s) => ({ held: [...(alert.key ? s.held.filter((x) => x.key !== alert.key) : s.held), alert] }));
    const end = quietEndsAt(quiet);
    if (end) scheduleAt("alerts.release", end + 1000, releaseHeld);
    return alert.id;
  }
  // A game or a full-screen video in front: no toast and no sound. App notifications stay in the
  // notification centre; a sticky alert (a finished timer) waits and shows once it is gone.
  if (useShell.getState().visibility === "suppressed") {
    if (alert.sticky) show([alert]);
    return alert.id;
  }
  show([alert]);
  sound(alert.kind, alert.silent);
  return alert.id;
}

// Going full screen clears the toasts on screen, except sticky ones (they show again after).
useShell.subscribe((s, prev) => {
  if (s.visibility !== "suppressed" || prev.visibility === "suppressed") return;
  const { shown } = useAlerts.getState();
  if (shown.some((a) => !a.sticky)) useAlerts.setState({ shown: shown.filter((a) => a.sticky) });
});

/** Shows what quiet hours held back (the newest few, plus a count of the rest). */
export function releaseHeld(): void {
  cancelScheduled("alerts.release");
  const held = useAlerts.getState().held;
  if (!held.length) return;
  if (inQuietHours(useAutomations.getState().quiet)) {
    const end = quietEndsAt(useAutomations.getState().quiet);
    if (end) scheduleAt("alerts.release", end + 1000, releaseHeld);
    return;
  }
  useAlerts.setState({ held: [] });
  const recent = held.slice(-(MAX_SHOWN - 1));
  const extra = held.length - recent.length;
  const list: Alert[] = [...recent];
  if (extra > 0) {
    list.unshift({ id: `held${Date.now()}`, at: Date.now(), kind: "automation", title: `${extra} more alert${extra === 1 ? "" : "s"} held in quiet hours`, body: held.slice(0, extra).map((a) => a.title).join(" · ") });
  }
  show(list);
  const loud = held.find((a) => !a.silent);
  if (loud) sound(loud.kind);
}

/** Seconds an app notification stays above the dock (Settings > Notifications). */
export const TOAST_SECONDS_KEY = "automations.toastSeconds";
export const TOAST_SECONDS = { min: 2, max: 30, fallback: 3 } as const;

/** A usable number of seconds from whatever was saved. */
export function toastSeconds(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return TOAST_SECONDS.fallback;
  return Math.round(Math.min(TOAST_SECONDS.max, Math.max(TOAST_SECONDS.min, v)));
}

/** How long a dismissed toast takes to fade and fold away (AlertHost's exit animation). */
export const ALERT_EXIT_MS = 320;

/** Marks toasts as leaving (they animate out), then removes them once the animation is over. */
function leave(match: (a: Alert) => boolean): void {
  const ids = useAlerts.getState().shown.filter((a) => match(a) && !a.leaving).map((a) => a.id);
  if (!ids.length) return;
  const gone = new Set(ids);
  useAlerts.setState((s) => ({ shown: s.shown.map((a) => (gone.has(a.id) ? { ...a, leaving: true } : a)) }));
  setTimeout(() => useAlerts.setState((s) => ({ shown: s.shown.filter((a) => !gone.has(a.id)) })), ALERT_EXIT_MS);
}

export function dismissAlert(id: string): void {
  leave((a) => a.id === id);
}

/** Fill in a late sender photo without replaying the sound or restarting the timer. */
export function updateAlertImage(key: string, image: string): void {
  const match = (a: Alert) => a.key === key && !a.leaving && !a.image;
  const fill = (a: Alert) => match(a) ? { ...a, image } : a;
  useAlerts.setState((s) => {
    if (!s.shown.some(match) && !s.held.some(match)) return s;
    return { shown: s.shown.map(fill), held: s.held.map(fill) };
  });
}

export function dismissKey(key: string): void {
  useAlerts.setState((s) => ({ held: s.held.filter((a) => a.key !== key) }));
  leave((a) => a.key === key);
}
