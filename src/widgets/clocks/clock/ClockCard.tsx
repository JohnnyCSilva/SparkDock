import { ClockWidth } from "../ClockWidth";
import { MonthGrid } from "../MonthGrid";
import { Clock } from "lucide-react";
import { isoWeek, longDate, timeParts } from "../../../core/format";
import { useNow } from "../../../core/useVisible";
import type { CardProps } from "../../../core/widget";
import { CardFrame, Section, Segmented, SettingRow, Toggle } from "../../../ui";
import { useClockPrefs, type ClockConfig } from "./config";

export function ClockCard({ config, setConfig }: CardProps<ClockConfig>) {
  const { hour24 } = useClockPrefs(config);
  const now = useNow("second");
  const t = timeParts(now, hour24);
  const start = new Date(now.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1;
  const daysInYear = new Date(now.getFullYear(), 1, 29).getDate() === 29 ? 366 : 365;

  return (
    <CardFrame title="Clock" subtitle={longDate(now)} icon={Clock}>
      <div className="mb-1 flex items-baseline gap-1 font-semibold tabular-nums">
        <span className="text-[40px] leading-none">{t.main}</span>
        <span className="text-[22px] text-dim">:{t.seconds}</span>
        {t.period && <span className="text-[16px] text-dim">{t.period}</span>}
      </div>
      <div className="mb-3 text-[12px] text-dim">
        Week {isoWeek(now)} · Day {dayOfYear} of {daysInYear}
      </div>
      <MonthGrid today={now} />
      <ClockOptions config={config} setConfig={setConfig} />
    </CardFrame>
  );
}

export function ClockEditor(props: CardProps<ClockConfig>) {
  return <CardFrame title="Clock" icon={Clock}><ClockOptions {...props} /></CardFrame>;
}

function ClockOptions({ config, setConfig }: Pick<CardProps<ClockConfig>, "config" | "setConfig">) {
  return (
      <Section title="This clock" className="mt-3 mb-0">
        <ClockWidth width={config.width} onChange={width => setConfig({ width })} />
        <SettingRow label="Format">
          <Segmented
            value={config.format}
            options={[
              { value: "auto", label: "Auto" },
              { value: "12", label: "12h" },
              { value: "24", label: "24h" },
            ]}
            onChange={(format) => setConfig({ format })}
          />
        </SettingRow>
        <SettingRow label="Seconds">
          <Segmented
            value={config.seconds}
            options={[
              { value: "auto", label: "Auto" },
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
            onChange={(seconds) => setConfig({ seconds })}
          />
        </SettingRow>
        <SettingRow label="Show the date">
          <Toggle checked={config.showDate} onChange={(showDate) => setConfig({ showDate })} />
        </SettingRow>
      </Section>
  );
}
