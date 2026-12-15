import { CloudSunRain, Navigation } from "lucide-react";
import { defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { TileSampleBadge } from "../../../ui/TileSampleBadge";
import { condition } from "../conditions";
import { temp, today, useWeather } from "../shared";
import { SKY_TILE_STYLE, skyBackground, skyIconColor } from "../skyColors";

function SkyTile({ size, isSample }: TileProps) {
  const w = useWeather({ sample: isSample });
  const cur = w.data.current;
  const day = today(w.data);
  const c = condition(cur.code, cur.isDay);
  const Icon = c.icon;
  const iconColor = skyIconColor(cur.code, cur.isDay);
  const small = Math.max(9, Math.round(size * 0.18));
  const city = w.place?.name ?? "Pick your city";
  return (
    <TileFrame
      className="items-stretch justify-between border-white/15 py-[calc(var(--tile-h)*0.1)] text-white"
      style={{ ...SKY_TILE_STYLE, background: skyBackground(cur.code, cur.isDay) }}
      title={`${c.label}${w.place ? ` in ${w.place.name}` : ""}`}
    >
      <div className="flex min-w-0 flex-col justify-between leading-none">
        <div className="flex min-w-0 items-center gap-[3px] font-semibold" style={{ fontSize: small }}>
          {/* A real city name is never translated; "Pick your city" is. */}
          <span translate={w.place ? "no" : undefined} className="truncate">
            {city}
          </span>
          {w.place?.auto && <Navigation size={Math.round(small * 0.75)} className="shrink-0 fill-white" strokeWidth={0} />}
        </div>
        <div className="font-normal tabular-nums tracking-tight" style={{ fontSize: Math.round(size * 0.44) }}>
          {temp(cur.temp, w.units)}
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-end justify-between leading-none">
        <Icon size={Math.round(size * 0.27)} style={{ color: iconColor }} strokeWidth={2} className="shrink-0" />
        <div className="flex min-w-0 flex-col items-end gap-[2px] font-medium" style={{ fontSize: small }}>
          <span className="max-w-full truncate">{c.label}</span>
          {day && (
            <span className="whitespace-nowrap tabular-nums text-white/85">
              <span>H:</span>
              {temp(day.max, w.units)} <span>L:</span>
              {temp(day.min, w.units)}
            </span>
          )}
        </div>
      </div>
      {w.isSample && <TileSampleBadge size={size} />}
    </TileFrame>
  );
}

export default defineWidget({
  id: "weather.sky",
  name: "Sky",
  category: "Weather",
  description: "Your city, the temperature, the conditions and today's high and low, on a sky that changes with the weather and the time of day.",
  keywords: ["weather", "temperature", "forecast", "sky", "high", "low", "conditions", "city", "ios"],
  icon: CloudSunRain,
  size: "l",
  Tile: SkyTile,
  Card: lazyPart(() => import("../WeatherCard").then((m) => m.WeatherCard)),
  cardSize: { width: 340 },
});
