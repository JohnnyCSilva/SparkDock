import { lazy, Suspense, useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { on } from "../core/backend";
import { useStartKey } from "./start";
import { CardHost } from "./CardHost";
import { ContextMenu } from "./ContextMenu";
import { DockStrip } from "./DockBar";
import { useKeyboardNav } from "./keyNav";
import { useGeometrySync, useHotkeys, useShell, useShellBridge } from "./shell";
import { ui, useDockUi, type PanelId } from "./ui";
import { WelcomeHint } from "./WelcomeHint";
import "./dock.css";

// A failed React.lazy promise stays rejected. Give each new opening a fresh
// wrapper while import() continues to cache successfully loaded modules.
const loaders = {
  start: () => import("../widgets/apps/start/StartMenu"),
  widgets: () => import("../picker/WidgetPicker").then(m => ({ default: m.WidgetPicker })),
  settings: () => import("../settings/SettingsPanel").then(m => ({ default: m.SettingsPanel })),
};

function FailedPanel({ id }: { id: PanelId }) {
  useEffect(() => {
    if (useDockUi.getState().panel === id) useDockUi.setState({ panel: null });
  }, [id]);
  return null;
}

function OpenPanel({ id }: { id: PanelId }) {
  const [Panel] = useState(() => lazy(loaders[id]));
  return (
    <ErrorBoundary name={id} fallback={<FailedPanel id={id} />}>
      <Suspense fallback={null}><Panel /></Suspense>
    </ErrorBoundary>
  );
}

/** Esc closes the top-most popover; a press outside every panel and tile closes them all. */
function useDismissal() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") ui.closeTop();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      const s = useDockUi.getState();
      const inMenu = Boolean(t?.closest('[data-sparkdock-panel="menu"]'));
      if (s.menu && !inMenu) ui.closeMenu();
      // The Apps tile's magnified icons are drawn in a layer of their own: pressing one is pressing the tile.
      if (inMenu || t?.closest("[data-sparkdock-panel]") || t?.closest("[data-sparkdock-tile], [data-sparkdock-magnify]")) return;
      ui.closeAll();
    };
    const onBlur = () => {
      // Clicking another app while we had focus.
      const s = useDockUi.getState();
      if (s.menu || s.card) useDockUi.setState({ menu: null, card: null });
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}

/** Tray menu and second launches. */
function useShellEvents() {
  useEffect(() => {
    const offPanel = on<PanelId>("shell", "open-panel", (panel) => ui.openPanel(panel));
    return () => offPanel();
  }, []);
}

/**
 * One right-click handler for the whole dock: on the bar or a tile it opens the dock menu above
 * the bar; inside a card, the picker or Settings it opens at the pointer and leaves them open.
 * A tile or card that shows its own menu calls preventDefault first; text fields keep theirs.
 */
function onContextMenu(e: ReactMouseEvent) {
  if (e.defaultPrevented) return;
  const t = e.target as HTMLElement;
  if (t.closest("input, textarea, [contenteditable=true]")) return;
  e.preventDefault();
  if (t.closest('[data-sparkdock-panel="menu"]')) return;
  const panel = t.closest<HTMLElement>("[data-sparkdock-panel]");
  if (panel) {
    ui.openMenu(e.clientX, panel.dataset.sparkdockInstance, { y: e.clientY, inside: true });
    return;
  }
  const tile = t.closest<HTMLElement>("[data-sparkdock-tile]");
  ui.openMenu(e.clientX, tile?.dataset.sparkdockTile);
}

/** Sends the dock geometry to Rust; its own component so slider drags don't re-render the dock. */
function GeometrySync() {
  useGeometrySync();
  return null;
}

// Switching popovers must not reconcile the strip and its widgets.
function Panels() {
  const panel = useDockUi((s) => s.panel);
  return panel ? <OpenPanel key={panel} id={panel} /> : null;
}

export function Dock() {
  useShellBridge();
  useHotkeys();
  useStartKey();
  useKeyboardNav();
  useDismissal();
  useShellEvents();
  const closing = useShell((s) => s.closing);
  // This window is being closed (Displays changed): unmount every widget first.
  if (closing) return null;
  return (
    <div className="pointer-events-none fixed inset-0 select-none" onContextMenu={onContextMenu}>
      <GeometrySync />
      <DockStrip />
      <CardHost />
      <ContextMenu />
      <WelcomeHint />
      <Panels />
    </div>
  );
}
