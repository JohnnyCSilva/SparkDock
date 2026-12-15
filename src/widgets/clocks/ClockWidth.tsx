import { useBarMetrics } from "../../dock/fit";
import { Slider } from "../../ui";

export function clockWidth({ width }: { width?: number }) {
  return typeof width === "number" && Number.isFinite(width) && width > 0
    ? Math.max(75, Math.min(300, Math.round(width)))
    : undefined;
}

export function ClockWidth({ width, onChange }: { width?: number; onChange: (width: number) => void }) {
  const { size, spacing } = useBarMetrics();
  const fixed = clockWidth({ width });
  return (
    <div className="py-2">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span>Width</span>
        {fixed && <span className="tabular-nums">{fixed} px</span>}
        <button type="button" className="text-accent disabled:text-dim" disabled={!fixed} onClick={() => onChange(0)}>Auto</button>
      </div>
      <Slider label="Width" value={fixed ?? Math.max(75, size * 2 + spacing)} min={75} max={300} step={1} onChange={onChange} />
    </div>
  );
}
