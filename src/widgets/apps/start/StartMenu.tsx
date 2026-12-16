import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { CircleUserRound, Pin, PinOff, Power, Search, Settings, X } from "lucide-react";
import { call, useService } from "../../../core/backend";
import { useStored } from "../../../core/store";
import { useBarMetrics } from "../../../dock/fit";
import { Popover } from "../../../dock/Popover";
import { useStart, type Layout } from "../../../dock/start";
import { onDismiss, ui } from "../../../dock/ui";
import { ErrorState } from "../../../ui/States";
import { cx } from "../../../ui/cx";
import { PowerMenu } from "../../system/controls/PowerMenu";
import { metrics, useAppsLook } from "../apps/config";
import { AppIcon } from "../shared/AppIcon";
import { launchEntry } from "../shared/actions";
import type { AppEntry } from "../types";
import { indexApps, place, search } from "./model";
import "./start.css";

const dimensions: Record<Layout, [number, number]> = {
  Dock: [530, 490], "Windows Glass": [630, 600], Compact: [310, 408],
  Launcher: [870, 610], Spotlight: [570, 370], Classic: [660, 540],
};
const empty: string[] = [];
const batch = 48;
type Popup = "power" | { app: AppEntry; x: number; y: number };

const Profile = memo(function Profile() {
  const { data } = useService<string>("fs", "expand", { path: "%USERNAME%" });
  return <button className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-hover" title="Your account"
    onClick={() => {
      ui.closeAll();
      void call("shell", "open", { target: "ms-settings:yourinfo" }).catch(console.warn);
    }}>
    <CircleUserRound size={20} className="shrink-0 text-dim" />
    {data && data !== "%USERNAME%" ? <span className="truncate" translate="no">{data}</span> : <span>Your account</span>}
  </button>;
});

export default function StartMenu() {
  const { layout, size, names, position } = useStart();
  const [width, height] = dimensions[layout] ?? dimensions.Dock;
  const factor = Math.min(125, Math.max(80, size)) / 100;
  const spotlight = layout === "Spotlight";
  const glass = layout === "Windows Glass";
  const dock = layout === "Dock";
  const launcher = layout === "Launcher";
  const compact = layout === "Compact";
  const look = useAppsLook();
  const { size: tileSize, spacing, padding } = useBarMetrics();
  const icon = metrics(Math.min(58, Math.max(38, tileSize)), look, spacing).icon;
  const installed = useService<AppEntry[]>("apps", "installed");
  const [ids, setIds] = useStored("apps.startPins", empty);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(batch);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [dragging, setDragging] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const skipClick = useRef(false);
  const drag = useRef<{ id: string; x: number; y: number; active: boolean } | null>(null);
  const index = useMemo(() => indexApps(installed.data ?? []), [installed.data]);
  const groups = useMemo(() => [...new Set(index.map(r => r.category))], [index]);
  const pinned = useMemo(() => {
    const apps = new Map(index.map(row => [row.entry.id, row.entry]));
    return ids.flatMap(id => apps.get(id) ?? []);
  }, [index, ids]);
  const results = useMemo(() => search(index, query, category), [index, query, category]);
  const browsing = !query.trim() && !category;
  const classic = layout === "Classic" && browsing;
  const list = spotlight || compact || classic;
  const visible = results.slice(0, limit);
  const first = browsing ? pinned[0] ?? results[0] : results[0];

  useEffect(() => {
    if (!popup) return;
    return onDismiss(() => {
      setPopup(null);
      input.current?.focus();
      return true;
    });
  }, [popup]);

  function filter(text: string, group = "") {
    setQuery(text);
    setCategory(group);
    setLimit(batch);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function launch(app: AppEntry, admin = false) {
    ui.closeAll();
    launchEntry(app, { admin });
  }
  function context(app: AppEntry, x: number, y: number) {
    const rect = root.current!.getBoundingClientRect();
    setPopup({ app, x: Math.max(6, Math.min(x - rect.left, rect.width - 218)), y: Math.max(6, Math.min(y - rect.top, rect.height - 132)) });
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!e.buttons) { drag.current = null; return; }
    if (!d || d.active || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.active = true;
    skipClick.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  }
  function drop(e: PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    setDragging(false);
    const zone = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-drop]");
    if (zone) {
      setIds(prev => place(prev, d.id, zone.dataset.drop));
      if (!browsing) filter("");
    }
  }

  function cell(app: AppEntry, pin: boolean) {
    const row = list && !pin && names;
    const base = row ? (compact ? 20 : 24) : launcher ? 52 : compact || spotlight ? 26 : glass ? 34 : 32;
    const px = dock ? icon : Math.round(base * (look.iconSize === "small" ? 0.85 : look.iconSize === "large" ? 1.15 : 1));
    return <button key={app.id} data-entry="" data-drop={pin ? app.id : undefined}
      aria-label={app.name} title={app.name} translate="no"
      className={cx("start-app group flex min-w-0 items-center rounded-tile hover:bg-hover focus-visible:bg-hover",
        row ? "gap-3 px-2 py-1.5 text-left" : "flex-col justify-center gap-1 p-1.5",
        dock && look.style === "cards" && "g-tile border border-line bg-tile hover:bg-tile-hover",
        classic && pin && "bg-input", dragging && pin && "ring-1 ring-accent")}
      onPointerDown={e => {
        skipClick.current = false;
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: app.id, x: e.clientX, y: e.clientY, active: false };
      }}
      onClick={e => { if (!e.detail || !skipClick.current) launch(app); }}
      onContextMenu={e => {
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        context(app, e.clientX || rect.left, e.clientY || rect.top);
      }}>
      <AppIcon source={app.icon} name={app.name} size={px} />
      {names && <span className="max-w-full truncate">{app.name}</span>}
    </button>;
  }

  const selected = popup && popup !== "power" ? popup.app : null;
  const hasPin = selected && ids.includes(selected.id);
  const tileRadius = Math.round(tileSize * 0.27);
  return <Popover id="start" anchor={position === "center" ? "center" : { left: position === "left" ? 0 : Number.MAX_SAFE_INTEGER, width: 0 }}
    radius={dock ? "calc(" + (tileRadius + padding) + "px * var(--g-radius-scale))" : undefined}
    width={width * factor} maxHeight={height * factor} offset={spotlight ? 42 : 0}
    className={cx("start-menu", dock && "start-dock", glass && "start-glass")}>
    <div ref={root} className="relative flex min-h-0 flex-col text-[12px]" data-layout={layout}
      style={{ height: height * factor, padding: compact ? 9 : launcher ? 22 : 14,
        "--start-cell": (launcher ? 98 : compact ? 61 : spotlight ? 92 : 88) + "px",
        "--g-radius-tile": dock ? "calc(" + tileRadius + "px * var(--g-radius-scale))" : undefined,
        "--start-gap": dock ? spacing + "px" : "4px",
      } as React.CSSProperties}
      onContextMenu={e => e.preventDefault()}
      onPointerMove={move} onPointerUp={drop} onPointerCancel={() => { drag.current = null; setDragging(false); }}
      onKeyDown={e => {
        if (popup || e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && e.target === input.current && first) launch(first);
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>("[data-entry]"));
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = buttons[i + (e.key === "ArrowDown" ? 1 : -1)];
        (next ?? input.current)?.focus();
      }}>
      <div className={cx("flex shrink-0 items-center gap-2.5 rounded-xl border border-card-line bg-input px-3 focus-within:border-accent",
        spotlight ? "h-14 text-[17px]" : "h-10 text-[13px]", launcher && "mx-auto w-2/3")}>
        <Search className="text-dim" size={spotlight ? 21 : 16} />
        <input ref={input} autoFocus placeholder="Search apps" aria-label="Search apps" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
          value={query} onChange={e => filter(e.target.value)} />
        {query && <button aria-label="Clear search" onClick={() => { filter(""); input.current?.focus(); }}><X size={15} /></button>}
      </div>
      {dragging && <div data-drop="" className="absolute inset-x-2 top-2 z-10 rounded-xl bg-accent p-3 text-center font-medium text-on-accent">Drop to pin</div>}
      <div ref={scroll} className={cx("g-scroll-y my-2 min-h-0 flex-1 overflow-y-auto px-1", classic && "grid grid-cols-[1fr_1.2fr] items-start gap-4")}>
        {installed.error ? <ErrorState message="Your installed apps couldn't be loaded." onRetry={installed.refresh} /> :
          !installed.data ? <div className="p-3 text-dim" aria-busy>Loading apps…</div> : <>
          {browsing && <section data-drop="" className={classic ? "col-start-2 row-start-1" : ""}>
            <h3 className="start-heading"><Pin size={13} />Pinned</h3>
            {pinned.length ? <div className="start-grid">{pinned.map(app => cell(app, true))}</div> :
              <p className="rounded-lg border border-dashed border-card-line px-3 py-2 text-dim">Drag apps here or right-click to pin.</p>}
          </section>}
          <section className={classic ? "col-start-1 row-start-1 min-w-0" : ""}>
            {glass && !query.trim() && <div className="mt-3 flex flex-wrap gap-1">
              {["", ...groups].map(group => <button key={group} aria-pressed={category === group}
                onClick={() => filter("", group)} className={cx("rounded-lg px-2.5 py-1.5", category === group ? "bg-accent text-on-accent" : "bg-input hover:bg-hover")}>
                {group || "All apps"}
              </button>)}
            </div>}
            <h3 className="start-heading">{query.trim() ? "Search results" : category || "All apps"}</h3>
            {results.length === 0 && <p className="p-2 text-dim">{query.trim() ? "No matching apps" : "No installed apps were found."}</p>}
            <div className={list && names ? "flex flex-col" : "start-grid"}>{visible.map(app => cell(app, false))}</div>
            {limit < results.length && <button className="w-full rounded-lg py-2 text-accent hover:bg-hover" onClick={() => setLimit(n => n + batch)}>Show more apps</button>}
          </section>
        </>}
      </div>
      <footer className="flex shrink-0 items-center gap-1 border-t border-card-line pt-2">
        <Profile />
        <button className="ml-auto rounded-lg p-2 hover:bg-hover" aria-label="Start menu settings" title="Start menu settings" onClick={() => ui.openPanel("settings", "start")}><Settings size={17} /></button>
        <button className="rounded-lg p-2 hover:bg-hover" aria-label="Power" title="Power" onClick={() => setPopup("power")}><Power size={18} /></button>
      </footer>
      {popup && <div className="absolute inset-0 z-10" onPointerDown={e => {
        if (e.target === e.currentTarget) { setPopup(null); input.current?.focus(); }
      }}>
        {popup === "power" ? <div className="g-panel g-scroll-y absolute right-2 bottom-2 max-h-[95%] w-60 max-w-[95%] overflow-y-auto">
          <PowerMenu close={ui.closeAll} isSample={false} customizable={false} />
        </div> : <div role="menu" className="g-panel absolute flex w-[210px] flex-col p-1.5" style={{ left: popup.x, top: popup.y }}>
          <button autoFocus role="menuitem" className="flex items-center gap-2 rounded-lg p-2 hover:bg-hover" onClick={() => {
            setIds(prev => hasPin ? prev.filter(id => id !== popup.app.id) : place(prev, popup.app.id));
            setPopup(null);
            filter("");
            input.current?.focus();
          }}>{hasPin ? <PinOff size={15} /> : <Pin size={15} />}{hasPin ? "Unpin from Start" : "Pin to Start"}</button>
          <button role="menuitem" className="rounded-lg p-2 text-left hover:bg-hover" onClick={() => launch(popup.app)}>Open</button>
          <button role="menuitem" className="rounded-lg p-2 text-left hover:bg-hover" onClick={() => launch(popup.app, true)}>Run as administrator</button>
        </div>}
      </div>}
    </div>
  </Popover>;
}
