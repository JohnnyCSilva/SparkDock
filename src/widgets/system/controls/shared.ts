import { create } from "zustand";
import type { CardProps } from "../../../core/widget";
import { lazyPart } from "../../../core/widget";

export type Panel = "volume" | "tray" | "notifications" | "power";

export interface PowerStatus {
  updatesPending: boolean;
  canSleep: boolean;
  canHibernate: boolean;
}

/** Which button opened the card (one tile on the dock at a time shows its panel). */
export const usePanel = create<{ panel: Panel }>()(() => ({ panel: "volume" }));

/** Each panel keeps the width of the widget it comes from. */
export const PANEL_WIDTH: Record<Panel, number> = { volume: 330, tray: 236, notifications: 360, power: 236 };

export const PANELS: Record<Panel, React.ComponentType<CardProps>> = {
  volume: lazyPart(() => import("../../media/output/OutputCard").then((m) => m.OutputCard)),
  tray: lazyPart(() => import("../tray").then((m) => m.TrayCard)),
  notifications: lazyPart(() => import("../notifications/NotificationsCard").then((m) => m.NotificationsCard)),
  power: lazyPart(() => import("./PowerMenu").then((m) => m.PowerMenu)),
};
