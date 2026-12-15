import { type ReactNode } from "react";
import { CalendarDays, type LucideIcon } from "lucide-react";
import { isoWeek, longDate, timeParts } from "../../core/format";
import { useSettings } from "../../core/store";
import { useNow } from "../../core/useVisible";
import { CardFrame, Section, Segmented, SettingRow } from "../../ui";
import { MonthGrid } from "./MonthGrid";

export type HourFormat = "auto" | "12" | "24";

/** "auto" follows Settings > General > Clock. */
export function useHour24(format: HourFormat | undefined): boolean {
  const clock24h = useSettings((s) => s.clock24h);
  return !format || format === "auto" ? clock24h : format === "24";
}

export function clockCardSize() { return { width: 300 }; }

export function FormatRow({ value, onChange }: { value: HourFormat; onChange: (v: HourFormat) => void }) {
  return (
    <SettingRow label="Format">
      <Segmented<HourFormat>
        value={value}
        options={[
          { value: "auto", label: "Auto" },
          { value: "12", label: "12h" },
          { value: "24", label: "24h" },
        ]}
        onChange={onChange}
      />
    </SettingRow>
  );
}

export function ClockShellCard({ title, icon, settings }: { title: string; icon?: LucideIcon; settings?: ReactNode; close: () => void }) {
  const hour24 = useSettings((s) => s.clock24h);
  const now = useNow("second");
  const t = timeParts(now, hour24);
  const start = new Date(now.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1;
  return (
    <CardFrame title={title} subtitle={longDate(now)} icon={icon ?? CalendarDays}>
      <div className="mb-1 flex items-baseline gap-1 font-semibold tabular-nums">
        <span className="text-[34px] leading-none">{t.main}</span>
        <span className="text-[18px] text-dim">:{t.seconds}</span>
        {t.period && <span className="text-[14px] text-dim">{t.period}</span>}
      </div>
      <div className="mb-3 text-[12px] text-dim">
        Week {isoWeek(now)} · Day {dayOfYear}
      </div>
      <MonthGrid today={now} />
      {settings && (
        <Section title="This tile" className="mt-3 mb-0">
          {settings}
        </Section>
      )}
    </CardFrame>
  );
}
