import { useEffect } from "react";
import { call, on } from "../core/backend";
import { createPersistedStore } from "../core/store";
import { isMainWindow, WINDOW_LABEL } from "../core/windowLabel";
import { ui, useDockUi } from "./ui";

export const layouts = ["Dock", "Windows Glass", "Compact", "Launcher", "Spotlight", "Classic"] as const;
export type Layout = typeof layouts[number];
interface Preferences {
  enabled: boolean;
  winKey: boolean;
  layout: Layout;
  names: boolean;
  position: "left" | "center" | "right" | "screen";
  size: number;
  /** Null inherits Appearance. Each layout can keep its own library view. */
  radius: number | null;
  folderLayouts: Layout[];
}

export const useStart = createPersistedStore<Preferences>("settings.start", {
  radius: null, folderLayouts: ["Windows Glass"],
  enabled: false, winKey: false, layout: "Dock", names: true, position: "center", size: 100,
});

export function toggleStart() {
  if (!useStart.getState().enabled) {
    void call("apps", "start_menu").catch(console.warn);
    return;
  }
  const open = useDockUi.getState().panel === "start";
  ui.closeAll();
  if (!open) ui.openPanel("start");
}

export function useStartKey() {
  const active = useStart((s) => s.enabled && s.winKey);
  useEffect(() => {
    if (!active) return;
    const off = on<string>("shell", "start", (label) => {
      if (label === WINDOW_LABEL) toggleStart();
      else if (useDockUi.getState().panel === "start") ui.closeAll();
    });
    let disposed = false;
    if (isMainWindow) {
      void call<boolean>("shell", "start_key", { enabled: true }).catch(() => false).then((ok) => {
        if (!ok && !disposed) useStart.setState({ winKey: false });
      });
    }
    return () => {
      disposed = true;
      off();
      if (isMainWindow) void call("shell", "start_key", { enabled: false }).catch(console.warn);
    };
  }, [active]);
}
