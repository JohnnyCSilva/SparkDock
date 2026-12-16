import { useRadius } from "../../appearance/radius";
import { Search } from "lucide-react";
import { layouts, useStart, type Layout } from "../../dock/start";
import { Segmented, Toggle } from "../../ui/controls";
import { cx } from "../../ui/cx";
import { Group, RangeRow, Row } from "../parts";

function Preview({ layout }: { layout: Layout }) {
  const spotlight = layout === "Spotlight";
  const glass = layout === "Windows Glass";
  const compact = layout === "Compact";
  const launcher = layout === "Launcher";
  const classic = layout === "Classic";
  const dots = (count: number, list = false) => Array.from({ length: count }, (_, i) =>
    <span key={i} className={cx("flex items-center gap-1", !list && "justify-center")}>
      <span className={cx("grid place-items-center rounded-[22%]", list ? "size-1.5" : "size-2.5",
        glass || classic ? "border border-card-line bg-input shadow-sm" : i % 3 ? "bg-dim" : "bg-accent")}>
        {(glass || classic) && <span className={cx("size-1 rounded-[22%]", i % 3 ? "bg-dim" : "bg-accent")} />}
      </span>
      {list && <span className="h-0.5 flex-1 bg-dim" />}
    </span>);
  return (
    <div aria-hidden className="flex h-[76px] items-center justify-center bg-tile">
      <div className={cx("border border-card-line bg-card p-1.5 shadow-sm", glass ? "rounded-xl" : "rounded-lg",
        compact ? "w-16" : launcher || glass ? "w-36" : "w-28")}>
        <div className={cx("flex items-center gap-1 rounded p-0.5", !glass && "bg-input", launcher && "mx-auto w-1/2", !spotlight && "mb-1")}>
          <Search size={8} /><span className="h-0.5 w-1/3 bg-dim" />
          {(spotlight || glass) && <span className="ml-auto size-1.5 rounded-full bg-accent" />}
        </div>
        {!spotlight && <div className="flex gap-1">
          {classic && <div className="flex w-1/2 flex-col gap-0.5 border-r border-line pr-1">{dots(3, true)}</div>}
          <div className={cx("grid flex-1 gap-1", compact ? "grid-cols-1" : launcher || glass ? "grid-cols-8" : classic ? "grid-cols-3" : "grid-cols-6")}>
            {dots(compact ? 4 : launcher || glass ? 24 : classic ? 6 : 12, compact)}
          </div>
        </div>}
      </div>
    </div>
  );
}

export function StartPage() {
  const s = useStart();
  const set = useStart.setState;
  const [radius] = useRadius();
  const grouped = s.folderLayouts.includes(s.layout);
  return <>
    <Group>
      <Row label="Use SparkDock Start menu" description="Turn off to use Windows Start.">
        <Toggle label="Use SparkDock Start menu" checked={s.enabled} onChange={(enabled) => set({ enabled })} />
      </Row>
    </Group>
    <div className="mb-3 grid grid-cols-3 gap-2">
      {layouts.map(layout => <button key={layout} aria-pressed={layout === s.layout} onClick={() => set({ layout })}
        className={cx("overflow-hidden rounded-xl border bg-input text-xs", layout === s.layout ? "border-accent ring-1 ring-accent" : "border-card-line hover:bg-hover")}>
        <Preview layout={layout} /><div className="py-1.5" translate="no">{layout}</div>
      </button>)}
    </div>
    <Group>
      <RangeRow label="Menu size" min={80} max={125} step={5} unit="%" value={s.size} onChange={size => set({ size })} />
      <Row label="Position">
        <Segmented value={s.position} onChange={position => set({ position })} options={[
          { value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }, { value: "screen", label: "Screen center" },
        ]} />
      </Row>
      <Row label="Group apps in folders" description="Applies to the selected layout.">
        <Toggle label="Group apps in folders" checked={grouped} onChange={enabled => set({
          folderLayouts: enabled ? [...s.folderLayouts, s.layout] : s.folderLayouts.filter(l => l !== s.layout),
        })} />
      </Row>
      <Row label="Use app corner radius">
        <Toggle label="Use app corner radius" checked={s.radius == null} onChange={inherit => set({ radius: inherit ? null : radius })} />
      </Row>
      {s.radius != null && <RangeRow label="Start menu corner radius" min={0} max={32} value={s.radius} onChange={radius => set({ radius })} />}
      <Row label="Show app names"><Toggle label="Show app names" checked={s.names} onChange={names => set({ names })} /></Row>
      <Row label="Open with the Windows key" description="Windows shortcuts stay available.">
        <Toggle label="Open with the Windows key" checked={s.enabled && s.winKey} disabled={!s.enabled} onChange={winKey => set({ winKey })} />
      </Row>
    </Group>
  </>;
}
