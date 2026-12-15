import { AppWindow, BatteryMedium, Bell, Keyboard, LayoutGrid, Lock, Power, Scissors, SunMoon, Volume2, type LucideIcon } from "lucide-react";
import { create } from "zustand";
import { ui, useDockUi } from "../../../dock/ui";
import type { CardProps, WidgetConfig } from "../../../core/widget";
import { lazyPart } from "../../../core/widget";
import { ALL_TOGGLES, viewOf, type ToggleId } from "./toggles";
import { CenterIcon } from "../command-center/icon";
import { BatteryCard } from "../shared/battery";
import type { ToggleState } from "../shared/types";

/** Buttons that open a panel over themselves. */
export type PanelButton = "commandCenter" | "volume" | "battery" | "tray" | "notifications" | "power";
/** One-click actions. */
export type ActionButton = "keyboard" | "theme" | "showDesktop" | "screenshot" | "lock";
/** Everything the tile can hold: panels, Windows switches and actions. */
export type ControlId = PanelButton | ToggleId | ActionButton;

/** Wi-Fi and Bluetooth open their own list (the other switches just flip). */
export type Panel = PanelButton | "wifi" | "bluetooth" | "customize";

export interface WifiNetwork {
  ssid: string;
  signal: number;
  secured: boolean;
  connected: boolean;
  known: boolean;
}

export interface WifiList {
  adapter: boolean;
  denied: boolean;
  networks: WifiNetwork[];
}

export interface ControlsConfig extends WidgetConfig {
  buttons: ControlId[];
  shape?: "circle" | "square" | "rounded";
  indicator?: "line" | "fill" | "dot" | "color" | "none";
}

export const PANEL_BUTTONS: PanelButton[] = ["commandCenter", "volume", "battery", "tray", "notifications", "power"];
export const ACTION_BUTTONS: ActionButton[] = ["keyboard", "theme", "showDesktop", "screenshot", "lock"];
export const ALL_CONTROLS: ControlId[] = [...PANEL_BUTTONS, ...ALL_TOGGLES, ...ACTION_BUTTONS];
export const DEFAULT_BUTTONS: ControlId[] = ["volume", "tray", "notifications", "power"];
export const MAX_BUTTONS = 10;

const FIXED: Record<PanelButton | ActionButton, { label: string; icon: LucideIcon }> = {
  commandCenter: { label: "Command Center", icon: CenterIcon },
  volume: { label: "Volume", icon: Volume2 },
  battery: { label: "Battery", icon: BatteryMedium },
  tray: { label: "Tray icons", icon: LayoutGrid },
  notifications: { label: "Notifications", icon: Bell },
  power: { label: "Power", icon: Power },
  keyboard: { label: "Keyboard", icon: Keyboard },
  theme: { label: "Light / dark mode", icon: SunMoon },
  showDesktop: { label: "Show desktop", icon: AppWindow },
  screenshot: { label: "Screenshot a region", icon: Scissors },
  lock: { label: "Lock", icon: Lock },
};

export const isToggle = (id: ControlId): id is ToggleId => (ALL_TOGGLES as string[]).includes(id);
export const isPanel = (id: ControlId): id is PanelButton => (PANEL_BUTTONS as string[]).includes(id);

/** Name and icon for the customize list. */
export function controlInfo(id: ControlId, s?: ToggleState): { label: string; icon: LucideIcon; available: boolean } {
  if (isToggle(id)) {
    const v = viewOf(id, s, {});
    return { label: v.label, icon: v.icon, available: !s || v.available };
  }
  return { ...FIXED[id], available: true };
}

/** The saved buttons, without unknown ids (a later version may drop one). */
export function chosenButtons(cfg: ControlsConfig): ControlId[] {
  const list = Array.isArray(cfg.buttons) ? cfg.buttons.filter((b) => ALL_CONTROLS.includes(b)) : DEFAULT_BUTTONS;
  return list.length ? [...new Set(list)].slice(0, MAX_BUTTONS) : DEFAULT_BUTTONS;
}

export interface PowerStatus {
  updatesPending: boolean;
  canSleep: boolean;
  canHibernate: boolean;
}

/** Which button opened the card. */
export const usePanel = create<{ panel: Panel }>()(() => ({ panel: "volume" }));

/** Each panel keeps the width of the widget it comes from. */
export const PANEL_WIDTH: Record<Panel, number> = { commandCenter: 350, volume: 330, battery: 320, tray: 236, notifications: 360, power: 236, wifi: 320, bluetooth: 320, customize: 320 };

export const PANELS: Record<Panel, React.ComponentType<CardProps>> = {
  commandCenter: lazyPart(() => import("../command-center/CenterCard").then(m => m.EmbeddedCenter)),
  volume: lazyPart(() => import("../../media/output/OutputCard").then((m) => m.OutputCard)),
  battery: BatteryCard,
  tray: lazyPart(() => import("../tray").then((m) => m.TrayCard)),
  notifications: lazyPart(() => import("../notifications/NotificationsCard").then((m) => m.NotificationsCard)),
  power: lazyPart(() => import("./PowerMenu").then((m) => m.PowerMenu)),
  wifi: lazyPart(() => import("./WifiPanel").then((m) => m.WifiPanel)),
  bluetooth: lazyPart(() => import("./BluetoothPanel").then((m) => m.BluetoothPanel)),
  customize: lazyPart(() => import("./Customize").then((m) => m.Customize as React.ComponentType<CardProps>)),
};

/** Opens the button choice in place of the current panel (from the Power menu). */
export function openCustomize(): void {
  const card = useDockUi.getState().card;
  usePanel.setState({ panel: "customize" });
  // A new anchor object re-renders the card host, which reads the new width.
  if (card) ui.openCard(card.instanceId, { ...card.anchor });
}
