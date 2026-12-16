import { describe, expect, it } from "vitest";
import type { AppEntry, Pin, WindowInfo } from "../types";
import { buildDockApps, clickAction, entryFromWindow, entryMatches, groupPins, movePin, parseBadge, removePin, repairPin, withNotificationBadges } from "./grouping";
import { relaunchTarget } from "./actions";

const entry = (id: string, extra: Partial<AppEntry> = {}): AppEntry => ({ id, name: id, kind: "app", target: id, icon: id, ...extra });
const win = (hwnd: number, extra: Partial<WindowInfo> = {}): WindowInfo => ({
  hwnd,
  pid: hwnd,
  title: "w",
  appName: "App",
  minimized: false,
  foreground: false,
  flashing: false,
  hung: false,
  ...extra,
});

describe("apps grouping", () => {
  it("uses Steam's executable for open windows, new pins, existing pins and groups", () => {
    const exe = "c:\\program files (x86)\\steam\\steam.exe";
    const w = win(7, { aumid: "Valve.Steam.Client", exe, appName: "Steam" });
    const [running] = buildDockApps([], [w], { showRunning: true });
    expect(running.icon).toBe(exe);
    expect(relaunchTarget(running)?.target).toBe(exe);
    const pin = entryFromWindow(w);
    expect(pin).toMatchObject({ icon: exe, target: exe, id: "aumid:valve.steam.client" });
    const old = { ...pin, icon: "aumid:Valve.Steam.Client", target: "shell:AppsFolder\\Valve.Steam.Client" };
    expect(repairPin(old)).toEqual(pin);
    expect(repairPin({ kind: "group", id: "games", name: "Games", items: [old] })).toMatchObject({ items: [pin] });
    expect(buildDockApps([repairPin(old)], [w], { showRunning: true })).toHaveLength(1);
    expect(clickAction(buildDockApps([repairPin(old)], [], { showRunning: true })[0]).type).toBe("launch");
    const game = { ...old, kind: "url" as const, target: "steam://rungameid/123" };
    expect(repairPin(game)).toBe(game);
    const shortcut = { ...old, target: "C:\\Games\\Steam.lnk", icon: "custom.ico" };
    expect(repairPin(shortcut)).toBe(shortcut);
  });

  it("matches by app id, else by program", () => {
    const chrome = entry("chrome", { aumid: "Chrome", exe: "c:\\chrome.exe" });
    expect(entryMatches(chrome, win(1, { aumid: "chrome", exe: "c:\\chrome.exe" }))).toBe(true);
    // An installed web app runs from chrome.exe but has its own id.
    expect(entryMatches(chrome, win(2, { aumid: "Chrome._crx_abc", exe: "c:\\chrome.exe" }))).toBe(false);
    expect(entryMatches(chrome, win(3, { exe: "C:\\Chrome.exe" }))).toBe(true);
  });

  it("puts one icon per app, pins first", () => {
    const pins: Pin[] = [entry("code", { exe: "code.exe" }), entry("edge", { aumid: "MSEdge" })];
    const wins = [win(10, { exe: "code.exe", foreground: true }), win(11, { aumid: "Spotify" }), win(12, { aumid: "Spotify" })];
    const apps = buildDockApps(pins, wins, { showRunning: true });
    expect(apps.map((a) => a.key)).toEqual(["code", "edge", "aumid:spotify"]);
    expect(apps[0].active).toBe(true);
    expect(apps[2].windows.length).toBe(2);
    expect(buildDockApps(pins, wins, { showRunning: false }).length).toBe(2);
  });

  it("reads badges from titles", () => {
    expect(parseBadge("(3) Inbox - Outlook")).toBe(3);
    expect(parseBadge("Telegram (12)")).toBe(12);
    expect(parseBadge("[5] Chat")).toBe(5);
    expect(parseBadge("* Slack - Team")).toBe(0);
    expect(parseBadge("Notes (draft)")).toBe(null);
  });

  it("marks open apps with notifications (a dot, no number)", () => {
    const pins: Pin[] = [entry("wa", { aumid: "WhatsApp!App" }), entry("mail", { aumid: "Outlook!App" })];
    const wins = [win(1, { aumid: "whatsapp!app", title: "(1) WhatsApp" }), win(2, { exe: "spotify.exe", appName: "Spotify" })];
    const apps = buildDockApps(pins, wins, { showRunning: true });
    const notes = [
      { aumid: "WhatsApp!App", appName: "WhatsApp" },
      { aumid: "WhatsApp!App", appName: "WhatsApp" },
      { aumid: "Outlook!App", appName: "Outlook" },
      { aumid: "", appName: "Spotify" },
    ];
    const out = withNotificationBadges(apps, notes);
    // The title badge (1) is kept: it is drawn as the same dot.
    expect(out.find((a) => a.key === "wa")?.badge).toBe(1);
    // Outlook has notifications but no window open: no badge.
    expect(out.find((a) => a.key === "mail")?.badge).toBe(null);
    expect(out.find((a) => a.name === "Spotify")?.badge).toBe(0);
    expect(withNotificationBadges(apps, [])).toBe(apps);
  });

  it("clicks like the taskbar", () => {
    const base = { key: "k", name: "n", icon: "", kind: "app" as const, active: false, flashing: false, hung: false, badge: null };
    expect(clickAction({ ...base, windows: [] })).toEqual({ type: "launch" });
    expect(clickAction({ ...base, kind: "folder", windows: [] })).toEqual({ type: "stack" });
    expect(clickAction({ ...base, windows: [win(5)] })).toEqual({ type: "toggle", hwnd: 5 });
    expect(clickAction({ ...base, windows: [win(9), win(4, { foreground: true })] })).toEqual({ type: "focus", hwnd: 9 });
    expect(clickAction({ ...base, windows: [win(9), win(4)] })).toEqual({ type: "focus", hwnd: 9 });
  });

  it("groups, moves and removes pins", () => {
    const pins: Pin[] = [entry("a"), entry("b"), entry("c")];
    const grouped = groupPins(pins, 0, 1, "Chat");
    expect(grouped.length).toBe(2);
    expect(grouped[0].kind).toBe("group");
    expect(movePin(pins, 0, 2).map((p) => p.id)).toEqual(["b", "c", "a"]);
    const ungrouped = removePin(grouped, "a");
    expect(ungrouped.map((p) => p.id)).toEqual(["b", "c"]);
  });
});
