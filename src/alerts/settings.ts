import { createPersistedStore } from "../core/store";
import type { SoundId } from "./sounds";

export type AlertKind = "timer" | "todo" | "system";

interface AlertSettings {
  quiet: { enabled: boolean; from: string; to: string };
  sound: SoundId | "none";
  volume: number;
  /** Which kinds of alert play the sound. */
  soundFor: Record<AlertKind, boolean>;
}

const defaults: AlertSettings = {
  quiet: { enabled: false, from: "22:00", to: "07:30" },
  sound: "chime",
  volume: 0.6,
  soundFor: { timer: true, todo: true, system: false },
};

// Read sound and quiet hours from the legacy preferences, ignoring retired rules.
export const useAlertSettings = createPersistedStore<AlertSettings>("automations.settings", defaults, (s) => ({
  quiet: { ...defaults.quiet, ...s.quiet as AlertSettings["quiet"] },
  sound: (s.sound as AlertSettings["sound"]) ?? defaults.sound,
  volume: typeof s.volume === "number" ? s.volume : defaults.volume,
  soundFor: { ...defaults.soundFor, ...s.soundFor as AlertSettings["soundFor"] },
}));

/** "22:00" -> minutes since midnight (NaN when malformed). */
export function parseHm(hm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return NaN;
  return h * 60 + min;
}

/** True when `at` falls inside quiet hours (which may wrap midnight). */
export function inQuietHours(quiet: AlertSettings["quiet"], at: Date = new Date()): boolean {
  if (!quiet.enabled) return false;
  const from = parseHm(quiet.from);
  const to = parseHm(quiet.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return false;
  const now = at.getHours() * 60 + at.getMinutes();
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** The next moment quiet hours end, or null when not in them. */
export function quietEndsAt(quiet: AlertSettings["quiet"], at: Date = new Date()): number | null {
  if (!inQuietHours(quiet, at)) return null;
  const to = parseHm(quiet.to);
  const end = new Date(at);
  end.setHours(Math.floor(to / 60), to % 60, 0, 0);
  if (end.getTime() <= at.getTime()) end.setDate(end.getDate() + 1);
  return end.getTime();
}
