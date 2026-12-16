import { Search } from "lucide-react";
import { layouts, useStart, type Layout } from "../../dock/start";
import { Segmented, Toggle } from "../../ui/controls";
import { cx } from "../../ui/cx";
import { Group, RangeRow, Row } from "../parts";

function Preview({ layout }: { layout: Layout }) {
  const list = layout === "Spotlight" || layout === "Compact";
  return (
    <div aria-hidden className="flex h-[76px] items-center justify-center bg-tile">
      <div className={cx("rounded-lg border border-card-line bg-card p-1.5 shadow-sm",
        layout === "Compact" ? "w-16" : layout === "Launcher" ? "w-36" : "w-28")}>
        <div className="mb-1 flex items-center gap-1 rounded bg-input p-0.5">
          <Search size={8} /><span className="h-0.5 w-1/3 bg-dim" />
        </div>
        <div className="flex gap-1">
          {layout === "Classic" && <div className="w-1/3 border-r border-line">{[1,2,3,4].map(i => <div key={i} className="my-1 h-1 w-3/4 rounded bg-dim" />)}</div>}
          <div className={cx("grid flex-1 gap-1", list ? "grid-cols-1" : layout === "Launcher" ? "grid-cols-8" : "grid-cols-6")}>
            {Array.from({ length: list ? layout === "Compact" ? 4 : 2 : layout === "Launcher" ? 24 : 12 }, (_, i) =>
              <div key={i} className={cx("flex items-center gap-1", !list && "justify-center")}>
                <span className={cx("rounded-[22%]", list ? "size-1.5" : "size-2.5", i % 3 === 0 ? "bg-accent" : "bg-dim")} />
                {list && <span className="h-0.5 w-2/3 bg-dim" />}
              </div>)}
          </div>
        </div>
        {layout === "Windows Glass" && <div className="mt-1 grid grid-cols-3 gap-1">{[1,2,3].map(i => <div key={i} className="h-2 rounded bg-track" />)}</div>}
      </div>
    </div>
  );
}

export function StartPage() {
  const s = useStart();
  const set = useStart.setState;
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
          { value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" },
        ]} />
      </Row>
      <Row label="Show app names"><Toggle label="Show app names" checked={s.names} onChange={names => set({ names })} /></Row>
      <Row label="Open with the Windows key" description="Windows shortcuts stay available.">
        <Toggle label="Open with the Windows key" checked={s.enabled && s.winKey} disabled={!s.enabled} onChange={winKey => set({ winKey })} />
      </Row>
    </Group>
  </>;
}
