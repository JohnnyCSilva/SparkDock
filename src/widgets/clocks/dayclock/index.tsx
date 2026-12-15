import { memo, useMemo, useLayoutEffect, useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { useNow } from "../../../core/useVisible";
import { defineWidget, type CardProps, type TileProps } from "../../../core/widget";
import { CardFrame, Section, SettingRow, TileFrame, Toggle } from "../../../ui";
import { ClockWidth, clockWidth } from "../ClockWidth";
import { clockCardSize, ClockShellCard, FormatRow, useHour24, type HourFormat } from "../shared";

type DayClockConfig = { width?: number; format: HourFormat; showDay: boolean; secondsRing: boolean };

/** The lit ticks of the seconds ring: the theme's accent. */
const RING_COLOR = "var(--g-accent)";
const TICKS = 60;

/** "TER." and "15 dez." in the PC's language. */
function dayParts(d: Date): { weekday: string; date: string } {
  return {
    weekday: d.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase(),
    // Day and month apart: some languages (pt-PT) turn { day, month: "short" } into "15/12".
    date: `${d.getDate()} ${d.toLocaleDateString(undefined, { month: "short" })}`,
  };
}

interface Tick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * 60 ticks along a rounded rectangle (inset `m`, corner radius `r`), clockwise from the top
 * centre like a watch's seconds, each pointing inwards `len` px. Pure.
 */
function ringTicks(width: number, height: number, m: number, r: number, len: number): Tick[] {
  const w = width - 2 * m;
  const h = height - 2 * m;
  if (w <= 0 || h <= 0) return [];
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const quarter = (Math.PI * rr) / 2;
  // [length, point at distance t along it -> position and inward normal]
  type Seg = [number, (t: number) => [number, number, number, number]];
  const line = (x: number, y: number, dx: number, dy: number, nx: number, ny: number): ((t: number) => [number, number, number, number]) => (t) => [x + dx * t, y + dy * t, nx, ny];
  const arc = (cx: number, cy: number, from: number): ((t: number) => [number, number, number, number]) => (t) => {
    const a = from + (rr > 0 ? t / rr : 0);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [cx + rr * c, cy + rr * s, -c, -s];
  };
  const L = m;
  const T = m;
  const R = m + w;
  const B = m + h;
  const segs: Seg[] = [
    [w / 2 - rr, line(width / 2, T, 1, 0, 0, 1)],
    [quarter, arc(R - rr, T + rr, -Math.PI / 2)],
    [h - 2 * rr, line(R, T + rr, 0, 1, -1, 0)],
    [quarter, arc(R - rr, B - rr, 0)],
    [w - 2 * rr, line(R - rr, B, -1, 0, 0, -1)],
    [quarter, arc(L + rr, B - rr, Math.PI / 2)],
    [h - 2 * rr, line(L, B - rr, 0, -1, 1, 0)],
    [quarter, arc(L + rr, T + rr, Math.PI)],
    [w / 2 - rr, line(L + rr, T, 1, 0, 0, 1)],
  ];
  const total = segs.reduce((sum, [l]) => sum + l, 0);
  const ticks: Tick[] = [];
  for (let i = 0; i < TICKS; i++) {
    let d = (i / TICKS) * total;
    let k = 0;
    while (k < segs.length - 1 && d > segs[k][0]) d -= segs[k++][0];
    const [x, y, nx, ny] = segs[k][1](d);
    ticks.push({ x1: x, y1: y, x2: x + nx * len, y2: y + ny * len });
  }
  return ticks;
}

/** Only the ring needs to update every second. */
const SecondsRing = memo(function SecondsRing({ size }: { size: number }) {
  const second = useNow("second").getSeconds();
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setBox(prev => prev.w === w && prev.h === h ? prev : { w, h });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const m = Math.max(3, size * 0.07);
  const len = Math.max(2.5, size * 0.065);
  const ticks = useMemo(() => ringTicks(box.w, box.h, m, Math.max(4, size * 0.2), len), [box, m, size, len]);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0" aria-hidden>
      <svg width={box.w} height={box.h} className="block">
        {ticks.map((t, i) => {
          const lit = i <= second;
          // The newest tick is brightest; a minute's trail fades out behind it.
          const opacity = lit ? Math.max(0.28, 1 - (second - i) / 48) : 1;
          return (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={lit ? RING_COLOR : "var(--g-track)"}
              strokeOpacity={opacity}
              strokeWidth={Math.max(1.2, size * 0.022)}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    </div>
  );
});

function DayClockTile({ config, size }: TileProps<DayClockConfig>) {
  const hour24 = useHour24(config.format);
  const ring = config.secondsRing !== false;
  const now = useNow("minute");
  const h = now.getHours();
  const hh = hour24 ? String(h).padStart(2, "0") : String(h % 12 || 12);
  const mm = String(now.getMinutes()).padStart(2, "0");
  const day = config.showDay ? dayParts(now) : null;
  const width = clockWidth(config);
  const scale = width ? Math.min(size, width / (hour24 ? 1.95 : 2.45)) : size;
  const big = Math.round(scale * (day ? 0.34 : 0.42));
  const small = Math.max(9, Math.round(scale * 0.16));
  const pad = Math.round(size * (ring ? 0.3 : 0.2));
  return (
    <div className="h-full shrink-0" style={{ width: width ?? "max-content", minWidth: width ? undefined : size }}>
      <TileFrame padded={false} style={{ paddingInline: width ? 0 : pad }} className="flex-col items-center justify-center leading-none" title={now.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}>
        {ring && <SecondsRing size={size} />}
        <div className="relative flex w-max flex-col items-center">
          {day && (
            <div translate="no" className="mb-[calc(var(--tile-h)*0.04)] flex items-baseline gap-[0.35em] whitespace-nowrap font-medium" style={{ fontSize: small }}>
              <span className="text-accent">{day.weekday}</span>
              <span className="text-dim">{day.date}</span>
            </div>
          )}
          <div className="flex items-baseline font-medium tabular-nums" style={{ fontSize: big }}>
            <span>{hh}</span>
            <span>:</span>
            <span>{mm}</span>
            {!hour24 && (
              <span className="ml-[0.2em] text-dim" style={{ fontSize: Math.round(big * 0.4) }}>
                {h >= 12 ? "PM" : "AM"}
              </span>
            )}
          </div>
        </div>
      </TileFrame>
    </div>
  );
}

function Options({ config, setConfig }: CardProps<DayClockConfig>) {
  return (
    <>
      <ClockWidth width={config.width} onChange={width => setConfig({ width })} />
      <FormatRow value={config.format} onChange={(format) => setConfig({ format })} />
      <SettingRow label="Show the day">
        <Toggle checked={config.showDay} onChange={(showDay) => setConfig({ showDay })} />
      </SettingRow>
      <SettingRow label="Seconds ring">
        <Toggle checked={config.secondsRing !== false} onChange={(secondsRing) => setConfig({ secondsRing })} />
      </SettingRow>
    </>
  );
}

function DayClockCard(props: CardProps<DayClockConfig>) {
  return <ClockShellCard title="Day Clock" icon={CalendarClock} close={props.close} settings={<Options {...props} />} />;
}

function DayClockEditor(props: CardProps<DayClockConfig>) {
  return (
    <CardFrame title="Day Clock" icon={CalendarClock}>
      <Section className="mb-0"><Options {...props} /></Section>
    </CardFrame>
  );
}

export default defineWidget<DayClockConfig>({
  id: "clocks.dayclock",
  name: "Day Clock",
  category: "Clocks",
  description: "Big hours and minutes inside a ring of ticks that light up with the seconds; the weekday and date can go above them.",
  keywords: ["time", "day", "date", "weekday", "clock", "seconds", "ring", "ios"],
  icon: CalendarClock,
  size: "m",
  fit: "content",
  Tile: DayClockTile,
  Card: DayClockCard,
  Editor: DayClockEditor,
  width: clockWidth,
  get cardSize() {
    return clockCardSize();
  },
  defaultConfig: { format: "auto", showDay: false, secondsRing: true },
});
