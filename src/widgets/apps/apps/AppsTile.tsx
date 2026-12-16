import { useImperativeHandle, type RefObject, type HTMLAttributes, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { registerHit } from "../../../dock/hitRegion";
import { setOverlayHeight } from "../../../dock/overlay";
import { createPortal } from "react-dom";
import { call, useTopicSelect } from "../../../core/backend";
import { isQuiet } from "../../system/notifications/types";
import type { TileProps } from "../../../core/widget";
import { useBarMetrics } from "../../../dock/fit";
import { useDock } from "../../../dock/layout";
import { Popover } from "../../../dock/Popover";
import type { Anchor } from "../../../dock/ui";
import { cx, TileFrame, TileSampleBadge } from "../../../ui";
import { activate, focusWindow, launchEntry, relaunchTarget } from "../shared/actions";
import { useFileDrop } from "../shared/dragdrop";
import {
  buildDockApps,
  entryFromWindow,
  groupPins,
  hasPin,
  movePin,
  removePin,
  withNotificationBadges,
  type DockApp,
  type NotificationRef,
} from "../shared/grouping";
import { anchorOf, closePopup, openPopup, usePopup, type PopupKind } from "../shared/popups";
import { SAMPLE_PINS } from "../shared/sample";
import { useWindowsShape } from "../shared/useWindows";
import { isGroup, type AppEntry, type Pin, type PinGroup } from "../types";
import { AppMenu } from "./AppMenu";

/** The Start button opens Windows' own Start menu (styled by the SparkDock Complete mod). */
function openWindowsStart() {
  void call("apps", "start_menu").catch(console.warn);
}
import { AppVisual } from "./AppVisual";
import { metrics, useAppsView, type AppsConfig, type AppsView, type Metrics } from "./config";
import { GroupPanel } from "./GroupPanel";
import { Magnifier, magnifyRamp, magnifyRoom, magnifySpread, padShare, type ItemHandlers, type MagnifyItem } from "./Magnifier";
import { Previews } from "./Previews";
import { StackPanel } from "./StackPanel";

const START_KEY = "__start";
const DRAG_THRESHOLD = 6;
const GROUP_HOLD_MS = 420;

interface Drag {
  key: string;
  from: number;
  pinned: boolean;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  started: boolean;
  rects: Map<string, { left: number; width: number }>;
  insert: number;
  groupOnto: number | null;
  candidate: number | null;
  candidateSince: number;
  off: boolean;
}

function HoverLabel({ anchor, text }: { anchor: Anchor; text: string }) {
  return createPortal(
    <Popover id="apps-label" anchor={anchor} width={Math.min(280, Math.ceil(text.length * 7.4 + 28))} className="pointer-events-none px-2.5 py-1 text-center text-[11.5px] whitespace-nowrap">
      <span className="truncate">{text}</span>
    </Popover>,
    document.body,
  );
}

/** The apps that have (non-quiet) notifications, as a stable JSON string ("" = none). */
function noteSenders(list: { access: string; items: NotificationRef[] } | undefined): string {
  if (list?.access !== "allowed") return "";
  const seen = new Map<string, NotificationRef>();
  for (const n of list.items) {
    if (isQuiet(n)) continue;
    const key = `${n.aumid.toLowerCase()}|${n.appName.toLowerCase()}`;
    if (!seen.has(key)) seen.set(key, { aumid: n.aumid, appName: n.appName });
  }
  if (seen.size === 0) return "";
  return JSON.stringify([...seen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v));
}

export function AppsTile({ instanceId, config: own, setConfig, size, openCard, isSample }: TileProps<AppsConfig>) {
  const config = useAppsView(own);
  // The bar's gap at this window's screen fit (`size` already is).
  const spacing = useBarMetrics().spacing;
  const edge = useDock((s) => s.edge);
  const { style, iconSize } = config;
  const m = useMemo(() => metrics(size, { style, iconSize }, style === "cards" ? spacing : 0), [size, style, iconSize, spacing]);
  // Not every title tick: a terminal's spinner would re-render the whole bar many times a second.
  const windows = useWindowsShape(isSample);
  const pins: Pin[] = isSample ? SAMPLE_PINS : (config.pins ?? []);

  // First run: start from the Windows taskbar's own pins.
  const seeded = useRef(false);
  useEffect(() => {
    if (isSample || config.pins !== undefined || seeded.current) return;
    seeded.current = true;
    call<AppEntry[]>("apps", "taskbar_pins")
      .then((list) => setConfig({ pins: list ?? [] }))
      .catch(() => setConfig({ pins: [] }));
  }, [isSample, config.pins, setConfig]);

  const seen = useRef(new Map<string, number>());
  // Notification counts for open apps (the same live list the Notifications widget reads).
  const noteBadges = !isSample && config.notificationBadges !== false;
  // Only which apps have notifications, as one string: new text or photos don't re-render the bar.
  const noteKey = useTopicSelect("system", "notifications", noteSenders, { enabled: noteBadges });
  const noteItems = useMemo(() => (noteBadges && noteKey ? (JSON.parse(noteKey) as NotificationRef[]) : undefined), [noteBadges, noteKey]);
  const apps = useMemo(
    () => withNotificationBadges(buildDockApps(pins, windows ?? [], { showRunning: config.showRunning, seen: seen.current }), noteItems ?? []),
    [pins, windows, config.showRunning, noteItems],
  );
  const pinnedCount = pins.length;
  const runningCount = apps.length - pinnedCount;

  const setPins = useCallback((next: Pin[]) => setConfig({ pins: next }), [setConfig]);

  // ---- layout ---------------------------------------------------------------------------------
  const rootRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const slots = (config.showStart ? 1 : 0) + apps.length;
  const divider = pinnedCount > 0 && runningCount > 0;
  const dividerW = divider ? (config.style === "cards" ? 1 + m.gap : 9) : 0;
  const empty = slots === 0;
  const width = empty
    ? size * 2
    : slots * m.slot + Math.max(0, slots - 1) * m.gap + dividerW + m.pad * 2;

  // ---- floating panels -------------------------------------------------------------------------
  const popup = usePopup((s) => (s.open && s.open.owner === instanceId ? s.open : null));
  const show = useCallback(
    (kind: PopupKind, key: string) => openPopup({ kind, owner: instanceId, key, anchor: anchorOf(els.current.get(key) ?? null) }),
    [instanceId],
  );
  const keepOn = useCallback((): Element | null => {
    if (!popup) return null;
    // While magnifying, presses land on the enlarged copy of the item, not the item itself.
    const copy = document.querySelector(`[data-sparkdock-magnify="${CSS.escape(instanceId)}"] [data-mag-key="${CSS.escape(popup.key)}"]`);
    return copy ?? els.current.get(popup.key) ?? null;
  }, [popup, instanceId]);
  const popupApp = popup ? apps.find((a) => a.key === popup.key) : undefined;
  useEffect(() => {
    if (popup && popup.key !== START_KEY && !popupApp) closePopup();
  }, [popup, popupApp]);

  // ---- hover: names and previews ----------------------------------------------------------------
  const [hovered, setHovered] = useState<string | null>(null);
  const [labelFor, setLabelFor] = useState<string | null>(null);
  const timers = useRef<{ label?: ReturnType<typeof setTimeout>; preview?: ReturnType<typeof setTimeout>; close?: ReturnType<typeof setTimeout> }>({});
  const clearTimer = (k: "label" | "preview" | "close") => {
    clearTimeout(timers.current[k]);
    timers.current[k] = undefined;
  };
  useEffect(() => () => ["label", "preview", "close"].forEach((k) => clearTimer(k as "label")), []);

  const enter = (app: DockApp | null, key: string) => {
    if (!config.magnify && config.hoverNames) setHovered(key);
    clearTimer("label");
    clearTimer("preview");
    clearTimer("close");
    if (config.hoverNames && !config.magnify) timers.current.label = setTimeout(() => setLabelFor(key), 320);
    const cur = usePopup.getState().open;
    if (config.previews && app && app.windows.length > 0 && app.kind !== "group") {
      const delay = cur?.kind === "preview" && cur.owner === instanceId ? 60 : 520;
      timers.current.preview = setTimeout(() => {
        setLabelFor(null);
        show("preview", key);
      }, delay);
    } else if (cur?.kind === "preview" && cur.owner === instanceId) {
      closePopup("preview");
    }
  };
  const leave = () => {
    setHovered(null);
    setLabelFor(null);
    clearTimer("label");
    clearTimer("preview");
    if (usePopup.getState().open?.kind === "preview") timers.current.close = setTimeout(() => closePopup("preview"), 280);
  };

  // ---- magnification ------------------------------------------------------------------------------
  // The strength eases from 0 to 1 when the pointer comes onto the tile and back to 0 when it
  // leaves; the scale and the tile's extra room follow it. Frames run only during those ramps; at
  // full strength each pointer move schedules one frame, and nothing runs while the pointer rests.
  const [magOn, setMagOn] = useState(false);
  const updateFrame = useRef<((frame: Frame | null) => void) | null>(null);
  const setMag = useCallback((frame: Frame | null) => {
    updateFrame.current?.(frame);
    setMagOn(frame !== null);
  }, []);
  const raf = useRef(0);
  const ramp = useRef({ from: 0, to: 0, start: 0, value: 0 });
  // Where the icons sat when magnification started (client x plus the scroll offsets above the
  // tile, so scrolling the dock doesn't count as a move). The padding keeps them there.
  const anchor = useRef<number | null>(null);
  const pointerX = useRef(0);
  // Pointer inside the tile, including its magnified copies (React enter/leave follow portals).
  const [inside, setInside] = useState(false);
  const insideRef = useRef(false);
  const measure = useCallback((): MagnifyItem[] => {
    const out: MagnifyItem[] = [];
    if (config.showStart) {
      const el = els.current.get(START_KEY);
      if (el) out.push({ key: START_KEY, start: true, rect: rectOf(el) });
    }
    for (const a of apps) {
      const el = els.current.get(a.key);
      if (el) out.push({ key: a.key, app: a, rect: rectOf(el) });
    }
    return out;
  }, [apps, config.showStart]);
  const frame = () => {
    raf.current = 0;
    const r = ramp.current;
    const { value, done } = magnifyRamp(r.from, r.to, performance.now() - r.start);
    r.value = value;
    const el = rootRef.current;
    if ((done && value <= 0) || !el) {
      anchor.current = null;
      setMag(null);
      return;
    }
    // The icons' left edge (the padding keeps it in place while the tile grows).
    const contentLeft = el.getBoundingClientRect().left + (parseFloat(el.style.paddingLeft) || 0);
    if (anchor.current === null) anchor.current = contentLeft + scrollOffset(el);
    setMag({ x: pointerX.current, items: measure(), strength: value, contentLeft });
    if (!done) raf.current = requestAnimationFrame(() => frameRef.current());
  };
  const frameRef = useRef(frame);
  useLayoutEffect(() => {
    frameRef.current = frame;
  });
  const kick = () => {
    if (!raf.current) raf.current = requestAnimationFrame(() => frameRef.current());
  };
  /** Ease towards on (1) or off (0), starting from the strength there is now. */
  const aim = (to: 0 | 1) => {
    const r = ramp.current;
    if (r.to !== to) ramp.current = { from: r.value, to, start: performance.now(), value: r.value };
    else if (to === 0 && r.value === 0) return;
    kick();
  };
  /** Off at once, no ramp (a drag starts, the setting is turned off). */
  const stopMag = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    ramp.current = { from: 0, to: 0, start: 0, value: 0 };
    anchor.current = null;
    setMag(null);
  }, [setMag]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const onRootMove = (e: RPointerEvent) => {
    lastPoint.current = { x: e.clientX, y: e.clientY };
    if (!config.magnify || isSample || dragRef.current?.started) return;
    // React sends moves inside a preview or menu here too (they are portals of this tile). Those
    // are not moves along the dock: the magnified icons stay as they are.
    if ((e.target as Element | null)?.closest?.("[data-sparkdock-panel]")) return;
    if (pointerX.current === e.clientX && ramp.current.to === 1) return;
    pointerX.current = e.clientX;
    aim(1);
  };
  const onRootEnter = () => {
    insideRef.current = true;
    setInside(true);
  };
  const onRootLeave = () => {
    insideRef.current = false;
    setInside(false);
    // Magnified apps stay put while one of their menus or previews is open (the pointer crosses a
    // gap on its way up to it); they go back when it closes.
    const open = usePopup.getState().open;
    if (open?.owner === instanceId && (open.kind === "menu" || open.kind === "preview")) return;
    aim(0); // keeps the last pointer x while it fades
  };
  useEffect(() => {
    if (popup || !magOn) return;
    // A preview or menu that closes under the pointer (a click in it) sends no leave event, so
    // look at what is under the pointer now.
    const p = lastPoint.current;
    const at = p && typeof document.elementFromPoint === "function" ? document.elementFromPoint(p.x, p.y) : null;
    const over = !!at && (!!rootRef.current?.contains(at) || !!at.closest(`[data-sparkdock-magnify="${CSS.escape(instanceId)}"]`));
    if (insideRef.current && p && !over) {
      insideRef.current = false;
      setInside(false);
    }
    if (!insideRef.current) aim(0);
  }, [popup, magOn, instanceId]);
  // The window or the bar changing size can move the tile: check the padding split and measure
  // the icons again.
  useEffect(() => {
    const bar = rootRef.current?.closest("[data-sparkdock-bar]");
    if (!magOn) return;
    // The animation frame already measures each slot and updates React.
    // Avoid a second render from ResizeObserver on every frame of the ramp.
    const recheck = () => kick();
    window.addEventListener("resize", recheck);
    const ro = bar && typeof ResizeObserver !== "undefined" ? new ResizeObserver(recheck) : undefined;
    if (bar) ro?.observe(bar);
    return () => {
      window.removeEventListener("resize", recheck);
      ro?.disconnect();
    };
  }, [magOn]);
  useEffect(() => {
    if (!config.magnify) stopMag();
  }, [config.magnify, stopMag]);
  // While the pointer is on the tile the window keeps room above the strip for the biggest icon
  // (the window only ever grows, so this never resizes it twice), and the window region takes in
  // that band over the tile so the enlarged icons are drawn and clickable. Released on leave.
  const magRoom = magnifyRoom(config.magnifyScale, m.height, config.hoverNames);
  const reserveMag = config.magnify && !isSample && (inside || magOn);
  useEffect(() => {
    if (!reserveMag) return;
    setOverlayHeight("apps-magnify", magRoom);
    const el = rootRef.current;
    const unhit = el ? registerHit(`apps-magnify:${instanceId}`, el, { kind: "panel", pad: 4, grow: magRoom }) : () => {};
    return () => {
      unhit();
      setOverlayHeight("apps-magnify", null);
    };
  }, [reserveMag, magRoom, instanceId]);
  // Menus and previews sit above the magnified icons, not over them.
  const lift = config.magnify && !isSample ? magRoom : 0;
  useEffect(() => {
    usePopup.setState({ lift });
    return () => usePopup.setState({ lift: 0 });
  }, [lift]);

  // ---- drag to reorder, group, or drag off to unpin --------------------------------------------
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragView] = useState<Drag | null>(null);
  const suppressClick = useRef(false);
  const groupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const onMove = useCallback(
    (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      d.dx = e.clientX - d.startX;
      d.dy = e.clientY - d.startY;
      if (!d.started) {
        if (Math.hypot(d.dx, d.dy) < DRAG_THRESHOLD) return;
        d.started = true;
        stopMag();
        setLabelFor(null);
        closePopup();
      }
      const me = d.rects.get(d.key);
      if (!me) return;
      const center = me.left + me.width / 2 + d.dx;
      d.off = d.pinned && Math.abs(d.dy) > m.height * 1.3;
      // Insert position among the pins.
      let insert = 0;
      let candidate: number | null = null;
      for (let i = 0; i < pinnedCount; i++) {
        const k = apps[i].key;
        if (k === d.key) continue;
        const r = d.rects.get(k);
        if (!r) continue;
        const c = r.left + r.width / 2;
        if (c < center) insert++;
        if (Math.abs(center - c) < r.width * 0.22 && apps[i].kind !== "folder" && apps[i].kind !== "file" && apps[d.from]?.kind !== "group") {
          candidate = i;
        }
      }
      d.insert = insert;
      if (candidate !== d.candidate) {
        d.candidate = candidate;
        d.groupOnto = null;
        clearTimeout(groupTimer.current);
        if (candidate !== null && d.pinned) {
          groupTimer.current = setTimeout(() => {
            if (dragRef.current === d && d.candidate === candidate) {
              d.groupOnto = candidate;
              setDragView({ ...d });
            }
          }, GROUP_HOLD_MS);
        }
      }
      setDragView({ ...d });
    },
    [apps, pinnedCount, m.height, stopMag],
  );

  const onUp = useCallback(() => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    clearTimeout(groupTimer.current);
    const d = dragRef.current;
    dragRef.current = null;
    setDragView(null);
    if (!d?.started) return;
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    const app = apps[d.from];
    if (!app) return;
    if (d.pinned) {
      if (d.off) setPins(removePin(pins, app.key));
      else if (d.groupOnto !== null) setPins(groupPins(pins, d.from, d.groupOnto));
      else if (d.insert !== d.from) setPins(movePin(pins, d.from, d.insert));
    } else if (app.windows[0] && Math.abs(d.dy) < m.height * 1.3) {
      // Dropping a running app between the pins pins it.
      const entry = entryFromWindow(app.windows[0]);
      if (!hasPin(pins, entry.id)) {
        const next = [...pins];
        next.splice(Math.min(d.insert, next.length), 0, entry);
        setPins(next);
      }
    }
  }, [onMove, apps, pins, setPins, m.height]);

  useEffect(() => () => onUp(), [onUp]);

  const startDrag = (e: RPointerEvent, app: DockApp, index: number) => {
    if (e.button !== 0) return;
    const rects = new Map<string, { left: number; width: number }>();
    for (const a of apps) {
      const el = els.current.get(a.key);
      if (el) {
        const r = el.getBoundingClientRect();
        rects.set(a.key, { left: r.left, width: r.width });
      }
    }
    dragRef.current = {
      key: app.key,
      from: index,
      pinned: index < pinnedCount,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      started: false,
      rects,
      insert: index,
      groupOnto: null,
      candidate: null,
      candidateSince: 0,
      off: false,
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // ---- files dragged in from Explorer -----------------------------------------------------------
  const [dropOver, setDropOver] = useState<string | null | undefined>(undefined);
  const dropTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useFileDrop(`apps:${instanceId}`, (ev) => {
    if (isSample) return;
    const key = ev.target?.closest<HTMLElement>("[data-app-key]")?.dataset.appKey ?? null;
    if (ev.type === "leave") {
      clearTimeout(dropTimer.current);
      setDropOver(undefined);
      return;
    }
    if (ev.type === "over") {
      if (key !== dropOver) {
        clearTimeout(dropTimer.current);
        const app = apps.find((a) => a.key === key);
        // Hovering a dragged file over an open app brings it to the front, to drop into it.
        if (app?.windows[0]) dropTimer.current = setTimeout(() => focusWindow(app.windows[0]), 650);
      }
      setDropOver(key);
      return;
    }
    clearTimeout(dropTimer.current);
    setDropOver(undefined);
    if (!ev.paths.length) return;
    const at = key ? apps.findIndex((a) => a.key === key) : -1;
    call<AppEntry[]>("apps", "resolve", { paths: ev.paths })
      .then((entries) => {
        const fresh = (entries ?? []).filter((x) => !hasPin(pins, x.id));
        if (!fresh.length) return;
        const next = [...pins];
        next.splice(at >= 0 && at < pinnedCount ? at + 1 : next.length, 0, ...fresh);
        setPins(next);
      })
      .catch((e) => console.warn("apps: could not pin", e));
  });

  // ---- actions ----------------------------------------------------------------------------------
  const onItemClick = (e: RMouseEvent, app: DockApp) => {
    e.stopPropagation();
    if (suppressClick.current || isSample) return;
    clearTimer("preview");
    setLabelFor(null);
    const cur = usePopup.getState().open;
    if (cur?.owner === instanceId && cur.key === app.key && (cur.kind === "stack" || cur.kind === "group")) {
      closePopup();
      return;
    }
    if (cur?.kind === "preview") closePopup("preview");
    if (e.shiftKey || e.ctrlKey) {
      const again = relaunchTarget(app);
      if (again) launchEntry(again, { admin: e.ctrlKey && e.shiftKey });
      return;
    }
    const next = activate(app);
    if (next) show(next, app.key);
  };

  const pinApp = (app: DockApp) => {
    const w = app.windows[0];
    if (!w) return;
    const entry = entryFromWindow(w);
    if (!hasPin(pins, entry.id)) setPins([...pins, entry]);
  };

  const renameGroup = (g: PinGroup, name: string) => setPins(pins.map((p) => (isGroup(p) && p.id === g.id ? { ...p, name } : p)));
  const ungroup = (g: PinGroup) => setPins(pins.flatMap((p) => (isGroup(p) && p.id === g.id ? p.items : [p])));

  // ---- render -----------------------------------------------------------------------------------
  const register = (key: string) => (el: HTMLElement | null) => {
    if (el) els.current.set(key, el);
    else els.current.delete(key);
  };
  const magnifying = magOn && config.magnify && !drag?.started;

  /** Pointer and click handlers of one app; the magnified copy of the app gets the same ones. */
  const itemHandlers = (app: DockApp, index: number): ItemHandlers =>
    isSample
      ? {}
      : {
          onPointerDown: (e) => {
            e.stopPropagation();
            startDrag(e, app, index);
          },
          onPointerEnter: () => enter(app, app.key),
          onPointerLeave: leave,
          onClick: (e) => onItemClick(e, app),
          onAuxClick: (e) => {
            if (e.button !== 1) return;
            e.preventDefault();
            e.stopPropagation();
            const again = relaunchTarget(app);
            if (again) launchEntry(again);
          },
          onContextMenu: (e) => {
            e.preventDefault();
            e.stopPropagation();
            clearTimer("preview");
            setLabelFor(null);
            show("menu", app.key);
          },
        };
  const startHandlers: ItemHandlers = isSample
    ? {}
    : {
        onPointerDown: (e) => e.stopPropagation(),
        onPointerEnter: () => enter(null, START_KEY),
        onPointerLeave: leave,
        onClick: (e) => {
          e.stopPropagation();
          setLabelFor(null);
          openWindowsStart();
        },
        onContextMenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setLabelFor(null);
          call("apps", "quick_menu").catch(() => {});
        },
      };
  const bindMagnified = (key: string): ItemHandlers => {
    if (key === START_KEY) return startHandlers;
    const index = apps.findIndex((a) => a.key === key);
    return index >= 0 ? itemHandlers(apps[index], index) : {};
  };

  const item = (app: DockApp, index: number): ReactNode => {
    const dragging = drag?.started && drag.key === app.key;
    const isTarget = drag?.groupOnto === index || (dropOver !== undefined && dropOver === app.key);
    return (
      <div
        key={app.key}
        ref={register(app.key)}
        data-app-key={app.key}
        role="button"
        aria-label={app.name}
        className={cx("relative shrink-0", !isSample && "g-press", dragging && "z-20")}
        style={{
          opacity: magnifying ? 0 : dragging && drag?.off ? 0.35 : 1,
          transform: dragging ? `translate(${drag!.dx}px, ${Math.max(-m.height * 2, Math.min(m.height * 2, drag!.dy))}px)` : undefined,
          transition: dragging ? "none" : undefined,
        }}
        {...itemHandlers(app, index)}
      >
        <AppVisual app={app} m={m} style={config.style} highlight={isTarget} showActive={config.highlightActive} />
      </div>
    );
  };

  const insertBar = (() => {
    if (!drag?.started || drag.groupOnto !== null || drag.off || !rootRef.current) return null;
    if (drag.pinned && drag.insert === drag.from) return null;
    const root = rootRef.current.getBoundingClientRect();
    const keys = apps.slice(0, pinnedCount).map((a) => a.key).filter((k) => k !== drag.key);
    let x: number;
    if (keys.length === 0) x = (config.showStart ? m.slot + m.gap : 0) + m.pad;
    else if (drag.insert >= keys.length) {
      const r = drag.rects.get(keys[keys.length - 1])!;
      x = r.left + r.width - root.left + m.gap / 2;
    } else {
      const r = drag.rects.get(keys[drag.insert])!;
      x = r.left - root.left - m.gap / 2;
    }
    return <span className="pointer-events-none absolute top-[12%] bottom-[12%] z-10 w-[3px] -translate-x-1/2 rounded-full bg-accent" style={{ left: x }} />;
  })();

  const content = (
    <>
      {config.showStart && (
        <div
          ref={register(START_KEY)}
          role="button"
          aria-label="Start"
          title={config.hoverNames && !config.magnify ? undefined : "Start"}
          className={cx("relative shrink-0", !isSample && "g-press")}
          style={{ opacity: magnifying ? 0 : 1 }}
          {...startHandlers}
        >
          <AppVisual start m={m} style={config.style} />
        </div>
      )}
      {apps.slice(0, pinnedCount).map((a, i) => item(a, i))}
      {divider && <span className={cx("shrink-0 self-center rounded-full bg-line", config.style === "icons" && "mx-1")} style={{ width: 1, height: m.height * 0.56, background: "var(--g-tile-line)", boxShadow: "0 0 0 0.5px var(--g-dim)" }} />}
      {apps.slice(pinnedCount).map((a, i) => item(a, pinnedCount + i))}
      {empty && (
        <div className="grid h-full w-full place-items-center rounded-tile border border-dashed border-line px-2 text-center text-[11px] leading-tight text-dim">
          Drop apps here
        </div>
      )}
      {insertBar}
    </>
  );

  const hoveredApp = labelFor ? apps.find((a) => a.key === labelFor) : undefined;
  const labelText = labelFor === START_KEY ? "Start" : hoveredApp?.name;
  const labelEl = labelFor ? els.current.get(labelFor) : undefined;

  return (
    <AnimatedStrip
      rootRef={rootRef}
      updateFrame={updateFrame}
      anchor={anchor}
      isSample={isSample}
      width={width}
      m={m}
      config={config}
      owner={instanceId}
      edge={edge}
      magnifying={magnifying}
      bind={bindMagnified}
      data-sparkdock-drop={`apps:${instanceId}`}
      className={cx("sparkdock-apps-root relative h-full", dropOver !== undefined && "rounded-tile ring-2 ring-accent/70")}
      onPointerMove={onRootMove}
      onPointerEnter={onRootEnter}
      onPointerLeave={onRootLeave}
    >
      {config.style === "cards" ? (
        <div className="relative flex h-full items-center" style={{ gap: m.gap }}>
          {content}
        </div>
      ) : (
        <TileFrame padded={false} className="relative" style={{ paddingInline: m.pad }}>
          {content}
        </TileFrame>
      )}
      {isSample && <TileSampleBadge />}

      {labelText && labelEl && !popup && !drag?.started && hovered === labelFor && <HoverLabel anchor={anchorOf(labelEl)} text={labelText} />}

      {popup?.kind === "menu" && popupApp && (
        <AppMenu
          app={popupApp}
          anchor={popup.anchor}
          pinned={popupApp.pin !== undefined || popupApp.group !== undefined}
          isSample={isSample}
          keepOpenOn={keepOn}
          onPin={() => pinApp(popupApp)}
          onUnpin={() => setPins(removePin(pins, popupApp.key))}
          onSettings={openCard}
        />
      )}
      {popup?.kind === "preview" && popupApp && popupApp.windows.length > 0 && (
        <Previews app={popupApp} anchor={popup.anchor} onEnter={() => clearTimer("close")} onLeave={() => (timers.current.close = setTimeout(() => closePopup("preview"), 280))} />
      )}
      {popup?.kind === "stack" && popupApp?.pin && <StackPanel entry={popupApp.pin} anchor={popup.anchor} keepOpenOn={keepOn} />}
      {popup?.kind === "group" && popupApp?.group && (
        <GroupPanel
          group={popupApp.group}
          windows={windows ?? []}
          anchor={popup.anchor}
          m={m}
          style={config.style}
          keepOpenOn={keepOn}
          onRename={(name) => renameGroup(popupApp.group!, name)}
          onUngroup={() => ungroup(popupApp.group!)}
          onStack={(a) => a.pin && launchEntry(a.pin)}
        />
      )}
    </AnimatedStrip>
  );
}

interface Frame {
  x: number;
  items: MagnifyItem[];
  strength: number;
  contentLeft: number;
}

// Only the padding and the portal change during a ramp. React can reuse the
// children (the dock icons and popovers) until the owning tile actually changes.
function AnimatedStrip({
  rootRef, updateFrame, anchor, isSample, width, m, config, owner, edge, magnifying, bind, children, ...rest
}: HTMLAttributes<HTMLDivElement> & {
  rootRef: RefObject<HTMLDivElement | null>;
  updateFrame: RefObject<((frame: Frame | null) => void) | null>;
  anchor: RefObject<number | null>;
  isSample: boolean;
  width: number;
  m: Metrics;
  config: AppsView;
  owner: string;
  edge: "top" | "bottom";
  magnifying: boolean;
  bind: (key: string) => ItemHandlers;
}) {
  const [mag, setFrame] = useState<Frame | null>(null);
  useImperativeHandle(updateFrame, () => setFrame, []);
  // Room for the magnified icons: 2 x pad of extra width, growing with the strength so the
  // neighbours part as the icons grow. How much of it goes on the left is measured (the dock's
  // alignment, Fill, scrolling and the tile's place all change how far the tile's left edge moves),
  // so the icons stay where they were when magnification started.
  const pad = config.magnify && mag ? Math.ceil(magnifySpread(config.magnifyScale) * m.slot) * mag.strength : 0;
  const [share, setShare] = useState(0.5);
  const padLeft = 2 * pad * share;
  const padRight = 2 * pad - padLeft;
  // After every render while padded (so also after the last frame of a ramp): the tile's left edge
  // depends only on its outer width, not on the split, so one correction before paint is exact.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || pad <= 0 || anchor.current === null) return;
    const moved = anchor.current - scrollOffset(el) - el.getBoundingClientRect().left;
    const next = padShare(moved, 2 * pad);
    if (Math.abs(next - share) * 2 * pad > 0.25) setShare(next);
  });
  return (
    <div ref={rootRef} {...rest}
      style={{
        width: isSample ? "100%" : width + pad * 2,
        paddingLeft: padLeft,
        paddingRight: padRight,
        // Never animate the width or padding: with "reduce motion" on, styles.css gives every
        // element a 1 ms transition, and the layout read right after a change would be stale.
        transitionProperty: "none",
      }}
    >
      {children}
      {magnifying && mag && (
        <Magnifier
          owner={owner}
          items={mag.items}
          x={mag.x}
          max={1 + (config.magnifyScale - 1) * mag.strength}
          // Also on screen: in a dock scrolled to its end the extra room can lie past the edge.
          bounds={{ left: Math.max(0, mag.contentLeft - padLeft), right: Math.min(window.innerWidth, mag.contentLeft + width + padRight) }}
          m={m}
          style={config.style}
          edge={edge}
          label={config.hoverNames}
          showActive={config.highlightActive}
          bind={bind}
        />
      )}
    </div>
  );
}

/** Sum of the horizontal scroll offsets above `el`: the dock's own scrolling isn't a layout change. */
function scrollOffset(el: HTMLElement): number {
  let sum = 0;
  for (let p = el.parentElement; p; p = p.parentElement) sum += p.scrollLeft;
  return sum;
}

function rectOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}
