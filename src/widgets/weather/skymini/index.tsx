import { CloudSun } from "lucide-react";
import { defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { TileSampleBadge } from "../../../ui/TileSampleBadge";
import { condition } from "../conditions";
import { temp, useWeather } from "../shared";
import { SKY_TILE_STYLE, skyBackground, skyIconColor } from "../skyColors";

/** The small Sky: the city and the temperature, with the conditions' icon, on the same painted sky. */
function SkyMiniTile({ size, isSample }: TileProps) {
  const w = useWeather({ sample: isSample });
  const cur = w.data.current;
  const c = condition(cur.code, cur.isDay);
  const Icon = c.icon;
  const city = w.place?.name ?? "Pick your city";
  return (
    <TileFrame
      className="justify-between gap-[calc(var(--tile-h)*0.08)] border-white/15 text-white"
      style={{ ...SKY_TILE_STYLE, background: skyBackground(cur.code, cur.isDay) }}
      title={`${c.label}${w.place ? ` in ${w.place.name}` : ""}`}
    >
      <div className="flex min-w-0 flex-col leading-none">
        {/* A real city name is never translated; "Pick your city" is. */}
        <span translate={w.place ? "no" : undefined} className="truncate font-semibold" style={{ fontSize: Math.max(9, Math.round(size * 0.18)) }}>
          {city}
        </span>
        <span className="mt-[calc(var(--tile-h)*0.04)] font-normal tracking-tight tabular-nums" style={{ fontSize: Math.round(size * 0.44) }}>
          {temp(cur.temp, w.units)}
        </span>
      </div>
      <Icon size={Math.round(size * 0.36)} style={{ color: skyIconColor(cur.code, cur.isDay) }} strokeWidth={2} className="shrink-0" />
      {w.isSample && <TileSampleBadge size={size} />}
    </TileFrame>
  );
}

export default defineWidget({
  id: "weather.skymini",
  name: "Sky Mini",
  category: "Weather",
  description: "The small Sky: your city and the temperature, with the conditions' icon, on the same changing sky.",
  keywords: ["weather", "temperature", "sky", "small", "mini", "city", "ios"],
  icon: CloudSun,
  size: "m",
  Tile: SkyMiniTile,
  Card: lazyPart(() => import("../WeatherCard").then((m) => m.WeatherCard)),
  cardSize: { width: 340 },
});
