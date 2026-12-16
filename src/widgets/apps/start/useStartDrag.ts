import { useEffect, useRef, useState, type PointerEvent } from "react";
import { isGroup, type Pin } from "../types";

// Match the Apps tile: a quick drop reorders, hovering over an icon groups.
export function useStartDrag(onDrop: (source: Pin, id: string, group: boolean) => void) {
  const [dragging, setDragging] = useState(false);
  const skipClick = useRef(false);
  const drag = useRef<{ app: Pin; x: number; y: number; active: boolean } | null>(null);
  const hover = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function clearTarget() {
    clearTimeout(timer.current);
    if (hover.current) delete hover.current.dataset.intent;
    hover.current = null;
  }
  useEffect(() => clearTarget, []);
  function start(e: PointerEvent, app: Pin) {
    skipClick.current = false;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { app, x: e.clientX, y: e.clientY, active: false };
  }
  function cancel() {
    clearTarget();
    drag.current = null;
    setDragging(false);
  }
  function target(e: PointerEvent) {
    return document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-drop]") ?? null;
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!e.buttons) return cancel();
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.active = true;
      skipClick.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    const el = target(e);
    if (el === hover.current) return;
    clearTarget();
    if (!el || el.dataset.drop === d.app.id) return;
    hover.current = el;
    el.dataset.intent = "move";
    if (el.dataset.drop && !isGroup(d.app)) {
      if (el.dataset.folder) el.dataset.intent = "group";
      else timer.current = setTimeout(() => { el.dataset.intent = "group"; }, 420);
    }
  }
  function drop(e: PointerEvent) {
    const d = drag.current;
    if (d?.active) {
      const el = target(e);
      if (el) onDrop(d.app, el.dataset.drop ?? "", el.dataset.intent === "group");
    }
    cancel();
  }
  return { start, dragging, skipClick, handlers: { onPointerMove: move, onPointerUp: drop, onPointerCancel: cancel } };
}
