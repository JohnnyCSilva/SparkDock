import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, CircleUserRound, FolderOpen, Grid2X2, Plus, Pin as PinIcon, PinOff, Power, Search, Settings, X } from "lucide-react";
import { radiusScale, useRadius } from "../../../appearance/radius";
import { call, isTauri, useService } from "../../../core/backend";
import { t } from "../../../core/i18n";
import { useStored } from "../../../core/store";
import { useBarMetrics, useFit } from "../../../dock/fit";
import { POPOVER_GAP, setFocusable } from "../../../dock/overlay";
import { Popover } from "../../../dock/Popover";
import { useStart, type Layout } from "../../../dock/start";
import { onDismiss, ui } from "../../../dock/ui";
import { ErrorState } from "../../../ui/States";
import { cx } from "../../../ui/cx";
import { PowerMenu } from "../../system/controls/PowerMenu";
import { metrics, useAppsLook } from "../apps/config";
import { AppIcon } from "../shared/AppIcon";
import { launchEntry } from "../shared/actions";
import { hasPin, removePin } from "../shared/grouping";
import { isGroup, type AppEntry, type Pin } from "../types";
import { folderPreviews, indexApps, search } from "./model";
import { place, resolvePins, savePins, type SavedPin } from "./pins";
import { useStartDrag } from "./useStartDrag";
import "./start.css";

const dimensions: Record<Layout, [number, number]> = {
  Dock: [530, 476], "Windows Glass": [704, 514], Compact: [306, 410],
  Launcher: [890, 574], Spotlight: [570, 354], Classic: [680, 524],
};
const empty: SavedPin[] = [];
const batch = 48;
type Popup = "power" | { app: Pin; x: number; y: number };

function watchResize(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}
function displayHeight() {
  // The native webview is only a strip, and grows when the menu opens.
  return isTauri ? window.screen.height : window.innerHeight;
}

const Profile = memo(function Profile({ small }: { small: boolean }) {
  const { data } = useService<string>("fs", "expand", { path: "%USERNAME%" });
  const user = data && data !== "%USERNAME%" ? data : undefined;
  return <button className="start-tool min-w-0" aria-label="Your account" title={user ?? "Your account"}
    onClick={() => {
      ui.closeAll();
      void call("shell", "open", { target: "ms-settings:yourinfo" }).catch(console.warn);
    }}>
    <CircleUserRound size={small ? 22 : 19} className="shrink-0" />
    {!small && (user ? <span className="truncate" translate="no">{user}</span> : <span>Your account</span>)}
  </button>;
});

const Art = memo(function Art({ app, px }: { app: Pin; px: number }) {
  return isGroup(app)
    ? <span className="start-folder" style={{ width: px + 10, height: px + 10 }}>
        {app.items.slice(0, 4).map(e => <AppIcon key={e.id} source={e.icon} name={e.name} size={Math.round(px * 0.44)} />)}
      </span>
    : <AppIcon source={app.icon} name={app.name} size={px} />;
});

export default function StartMenu() {
  const { layout, size, names, position, radius, folderLayouts } = useStart();
  const [globalRadius] = useRadius();
  const scale = radiusScale(radius ?? globalRadius);
  const grouped = folderLayouts.includes(layout);
  const [width, height] = dimensions[layout] ?? dimensions.Dock;
  const factor = Math.min(125, Math.max(80, size)) / 100;
  const spotlight = layout === "Spotlight";
  const glass = layout === "Windows Glass";
  const dock = layout === "Dock";
  const launcher = layout === "Launcher";
  const compact = layout === "Compact";
  const classic = layout === "Classic";
  const look = useAppsLook();
  const { size: tileSize, spacing, thickness } = useBarMetrics();
  const icon = metrics(Math.min(58, Math.max(38, tileSize)), look, spacing).icon;
  const installed = useService<AppEntry[]>("apps", "installed");
  const [saved, setSaved] = useStored("apps.startPins", empty);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [folderId, setFolderId] = useState("");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const index = useMemo(() => indexApps(installed.data ?? []), [installed.data]);
  const groups = useMemo(() => grouped ? folderPreviews(index) : [], [grouped, index]);
  const apps = useMemo(() => new Map(index.map(row => [row.entry.id, row.entry])), [index]);
  const pins = useMemo(() => resolvePins(saved, apps), [apps, saved]);
  const folder = pins.filter(isGroup).find(p => p.id === folderId);
  const browsing = !query.trim() && !category && !folder;
  const overview = grouped && browsing;
  const results = useMemo(() => overview || folder ? [] : search(index, query, category), [overview, folder, index, query, category]);
  const combined = glass || launcher || compact || spotlight;
  const entries = useMemo(() => {
    if (overview) return [];
    if (folder) return folder.items;
    if (!combined || !browsing) return results;
    const ids = new Set(pins.flatMap(p => isGroup(p) ? p.items.map(e => e.id) : p.id));
    return [...pins, ...results.filter(e => !ids.has(e.id))];
  }, [overview, folder, combined, browsing, pins, results]);
  const pageSize = launcher ? 24 : batch;
  const last = Math.max(0, Math.ceil(entries.length / pageSize) - 1);
  const current = Math.min(page, last);
  const visible = entries.slice(launcher ? current * pageSize : 0, (current + 1) * pageSize);
  const first = overview ? pins[0] ?? groups[0]?.apps[0] : browsing && !combined ? pins[0] ?? visible[0] : visible[0];
  const collapsed = spotlight && browsing && !expanded && !popup;
  const screenHeight = useFit(s => s.screenHeight);
  const viewport = useSyncExternalStore(watchResize, displayHeight);
  const centered = position === "screen";
  const distance = thickness + POPOVER_GAP;
  const available = (screenHeight || viewport) - 2 * distance;
  const menuHeight = collapsed ? 68 : Math.min(height * factor, centered ? Math.max(160, available) : Infinity);
  const offset = centered ? Math.max(0, (available - menuHeight) / 2) : spotlight ? 36 : 0;

  // React autofocus can run before a non-activating WebView gains native focus.
  useEffect(() => {
    if (isTauri) setFocusable(true);
    const field = input.current;
    const focusSearch = () => {
      if (field && (document.activeElement === document.body || document.activeElement === field)) field.focus({ preventScroll: true });
    };
    focusSearch();
    if (document.hasFocus()) return;
    window.addEventListener("focus", focusSearch, { once: true });
    return () => window.removeEventListener("focus", focusSearch);
  }, []);

  function filter(text = "", group = "", folder = "") {
    setQuery(text);
    setCategory(group);
    setFolderId(folder);
    setPage(0);
    setPopup(null);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function save(next: Pin[]) {
    setSaved(savePins(next));
    if (spotlight) setExpanded(true);
    filter();
    input.current?.focus();
  }
  function open(app: Pin, admin = false) {
    if (isGroup(app)) {
      filter("", "", app.id);
      input.current?.focus();
    } else {
      ui.closeAll();
      launchEntry(app, { admin });
    }
  }
  const drag = useStartDrag((source, id, group) => {
    const target = pins.find(p => p.id === id) ?? apps.get(id);
    save(place(pins, source, target, group, t("New folder")));
  });
  useEffect(() => {
    if (!popup && !folder && !category && !expanded) return;
    return onDismiss(() => {
      if (popup) setPopup(null);
      else if (folder || category) filter();
      else setExpanded(false);
      input.current?.focus();
      return true;
    });
  }, [popup, folder, category, expanded]);

  function cell(app: Pin, pin = false, preview = false) {
    const row = !preview && names && (compact || spotlight || (classic && !pin));
    const base = row ? (compact ? 19 : 23) : launcher ? 54 : glass ? 25 : 32;
    const px = preview ? (compact ? 21 : glass ? Math.round(icon * 56 / 48) : icon) : dock ? icon : Math.round(base * (look.iconSize === "small" ? 0.85 : look.iconSize === "large" ? 1.15 : 1));
    return <button key={app.id} data-entry="" data-drop={app.id} data-folder={isGroup(app) ? "yes" : undefined}
      aria-label={app.name} title={app.name} translate="no"
      className={cx("start-app", preview && "start-preview", row && "start-row", classic && pin && "start-tile", dock && look.style === "cards" && "g-tile start-card")}
      onPointerDown={e => drag.start(e, app)}
      onClick={e => { if (!e.detail || !drag.skipClick.current) open(app); }}
      onContextMenu={e => {
        e.preventDefault();
        const rect = root.current!.getBoundingClientRect();
        const item = e.currentTarget.getBoundingClientRect();
        setPopup({ app, x: Math.max(6, Math.min((e.clientX || item.left) - rect.left, rect.width - 218)),
          y: Math.max(6, Math.min((e.clientY || item.top) - rect.top, rect.height - 164)) });
      }}>
      <span className="start-art"><Art app={app} px={px} /></span>
      {names && !preview && <span className="start-name">{app.name}</span>}
    </button>;
  }

  const searchBox = <label className="start-search">
    {!glass && <Search className="shrink-0 text-dim" size={spotlight ? 22 : 16} />}
    <input ref={input} autoFocus placeholder={glass ? "Applications" : "Search apps"} aria-label="Search apps"
      className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-dim"
      value={query} onChange={e => filter(e.target.value)} />
    {query && <button aria-label="Clear search" onClick={() => { filter(); input.current?.focus(); }}><X size={15} /></button>}
  </label>;
  const profile = <Profile small={glass || classic || spotlight || launcher} />;
  const tools = <>
    <button className="start-tool" aria-label="Start menu settings" title="Start menu settings" onClick={() => ui.openPanel("settings", "start")}><Settings size={17} /></button>
    {glass && <button className="start-tool text-accent" aria-label="Search apps" title="Search apps" onClick={() => input.current?.focus()}><Search size={20} /></button>}
    <button className="start-tool" aria-label="Power" title="Power" onClick={() => setPopup("power")}><Power size={19} /></button>
  </>;
  const showPins = browsing && (overview ? pins.length > 0 : !combined);
  const selected = popup && popup !== "power" ? popup.app : null;
  const pinned = selected && hasPin(pins, selected.id);
  const tileRadius = Math.round(tileSize * 0.27);
  return <Popover id="start" anchor={centered || position === "center" ? "center" : { left: position === "left" ? 0 : Number.MAX_SAFE_INTEGER, width: 0 }}
    radius={16 * scale + "px"} radiusScale={scale}
    width={width * factor} maxHeight={menuHeight} offset={offset}
    className={cx("start-menu", dock && "start-dock", glass && "start-glass")}>
    <div ref={root} className="start-body" data-layout={layout}
      style={{ height: menuHeight, "--start-cell": (launcher ? 95 : glass ? 76 : compact ? 61 : 86) + "px",
        "--g-radius-tile": "calc(" + (dock ? tileRadius : 12) + "px * var(--g-radius-scale))",
        "--start-gap": dock ? spacing + "px" : "4px",
      } as React.CSSProperties}
      onContextMenu={e => e.preventDefault()} {...drag.handlers}
      onKeyDown={e => {
        if (popup || e.nativeEvent.isComposing) return;
        if (e.key === "Enter" && e.target === input.current && first && !collapsed) open(first);
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        if (collapsed) { setExpanded(true); return; }
        const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>("[data-entry]"));
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        (buttons[i + (e.key === "ArrowDown" ? 1 : -1)] ?? input.current)?.focus();
      }}>
      {classic && <aside>{profile}<span className="flex-1" />{tools}</aside>}
      <header>
        {(glass || launcher) && profile}
        {searchBox}
        {spotlight && <button className="start-tool" title="All apps" aria-label="All apps" onClick={() => { filter(); setExpanded(!expanded); }}><Grid2X2 size={17} /></button>}
        {spotlight && profile}
        {(glass || launcher || spotlight) && tools}
      </header>
      {drag.dragging && <div data-drop="" className="start-drop">Drop to pin</div>}
      {!collapsed && <div ref={scroll} key={category || folderId || "library"}
        onScroll={category && !launcher && current < last ? e => {
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) setPage(current + 1);
        } : undefined}
        className={cx("start-scroll g-scroll-y", classic && showPins && "start-split",
          (category || folder) && "start-folder-enter", overview && "start-overview")}>
        {installed.error ? <ErrorState message="Your installed apps couldn't be loaded." onRetry={installed.refresh} /> :
          !installed.data ? <div className="p-3 text-dim" aria-busy>Loading apps…</div> : <>
          {folder && <div className="start-folder-head">
            <button className="start-tool" aria-label="Back" onClick={() => filter()}><ArrowLeft size={17} /></button>
            <form key={folder.id} className="flex min-w-0 flex-1 gap-2" onSubmit={e => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name")).trim();
              if (name) setSaved(savePins(pins.map(p => p.id === folder.id ? { ...p, name } : p)));
              input.current?.focus();
            }}>
              <input name="name" aria-label="Group name" maxLength={48} defaultValue={folder.name} className="min-w-0 flex-1 rounded-lg bg-input px-2" />
              <button className="start-tool text-accent">Save</button>
            </form>
          </div>}
          {category && <button className="start-tool mb-2" title="Back" onClick={() => { filter(); input.current?.focus(); }}><ArrowLeft size={16} />{category}</button>}
          {showPins && <section data-drop="" className="start-pins">
            <h3><PinIcon size={13} />Pinned</h3>
            {pins.length ? <div className="start-grid">{pins.map(app => cell(app, true))}</div> :
              <p className="rounded-lg border border-dashed border-card-line px-3 py-2 text-dim">Drag apps here or right-click to pin.</p>}
          </section>}
          {overview ? <section className="min-w-0">
            <h3>Folders</h3>
            {groups.length === 0 && <p className="p-2 text-dim">No installed apps were found.</p>}
            <div className="start-folders">
              {groups.map(group => <div key={group.name} className="start-category">
                <div className="start-preview-grid">
                  {group.apps.map(app => cell(app, false, true))}
                  <button className="start-more" data-more={group.name} title={group.name} aria-label={group.name}
                    onClick={() => { filter("", group.name); input.current?.focus(); }}>
                    <Plus size={19} />
                  </button>
                </div>
                <button className="start-category-name" onClick={() => { filter("", group.name); input.current?.focus(); }}>{group.name}</button>
              </div>)}
            </div>
          </section> : <section className="min-w-0">
            {!combined && !folder && !category && <h3>{query.trim() ? "Search results" : "All apps"}</h3>}
            {entries.length === 0 && <p className="p-2 text-dim">{query.trim() ? "No matching apps" : "No installed apps were found."}</p>}
            <div className={(classic || compact || spotlight) && names ? "flex flex-col" : "start-grid"}>{visible.map(app => cell(app))}</div>
            {!launcher && current < last && <button className="w-full rounded-lg py-2 text-accent hover:bg-hover" onClick={() => setPage(current + 1)}>Show more apps</button>}
          </section>}
        </>}
      </div>}
      {launcher && last > 0 && <nav className="flex items-center justify-center gap-3">
        <button className="start-tool" disabled={!current} aria-label="Previous" onClick={() => { setPage(current - 1); if (scroll.current) scroll.current.scrollTop = 0; }}><ChevronLeft size={18} /></button>
        <span className="tabular-nums">{current + 1} / {last + 1}</span>
        <button className="start-tool" disabled={current === last} aria-label="Next" onClick={() => { setPage(current + 1); if (scroll.current) scroll.current.scrollTop = 0; }}><ChevronRight size={18} /></button>
      </nav>}
      {(compact || dock) && <footer>{profile}<span className="flex-1" />{tools}</footer>}
      {popup && <div className="absolute inset-0 z-10" onPointerDown={e => {
        if (e.target === e.currentTarget) { setPopup(null); input.current?.focus(); }
      }} onKeyDown={e => {
        if (e.key === "Escape") { e.stopPropagation(); setPopup(null); input.current?.focus(); }
      }}>
        {popup === "power" ? <div className={cx("g-panel g-scroll-y absolute max-h-[95%] w-60 max-w-[95%] overflow-y-auto",
          glass || launcher || spotlight ? "top-2 right-2" : classic ? "bottom-2 left-2" : "right-2 bottom-2")}>
          <PowerMenu close={ui.closeAll} isSample={false} customizable={false} />
        </div> : <div role="menu" className="g-panel start-options" style={{ left: popup.x, top: popup.y }}>
          {isGroup(popup.app) ? <>
            <button autoFocus role="menuitem" onClick={() => open(popup.app)}><FolderOpen size={15} />Open folder</button>
            <button role="menuitem" onClick={() => save(pins.flatMap(p => p === popup.app && isGroup(p) ? p.items : [p]))}>Ungroup</button>
          </> : <>
            <button autoFocus role="menuitem" onClick={() => save(pinned ? removePin(pins, popup.app.id) : place(pins, popup.app))}>
              {pinned ? <PinOff size={15} /> : <PinIcon size={15} />}{pinned ? "Unpin from Start" : "Pin to Start"}</button>
            {folder && <button role="menuitem" onClick={() => save(place(pins, popup.app))}>Remove from folder</button>}
            <button role="menuitem" onClick={() => open(popup.app)}>Open</button>
            <button role="menuitem" onClick={() => open(popup.app, true)}>Run as administrator</button>
          </>}
        </div>}
      </div>}
    </div>
  </Popover>;
}
