/** The painted sky behind the Sky widgets (weather.sky, weather.skymini). Not themed, on purpose. */

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";

/** WMO code (Open-Meteo) to the kind of sky the tile paints. */
export function skyOf(code: number): Sky {
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "rain";
}

/** Top and bottom of the sky, by day and by night. The tile is painted, not themed, on purpose. */
export const SKIES: Record<Sky, { day: [string, string]; night: [string, string] }> = {
  clear: { day: ["#2c7be0", "#62b1f1"], night: ["#0b1530", "#22376e"] },
  partly: { day: ["#4483c8", "#86b5e0"], night: ["#111b34", "#2c3b62"] },
  cloudy: { day: ["#5a6f88", "#8496ac"], night: ["#1a212d", "#333e51"] },
  fog: { day: ["#78838e", "#a6afb8"], night: ["#1d232b", "#3a424d"] },
  rain: { day: ["#3c4e67", "#62748c"], night: ["#131a27", "#2c3748"] },
  snow: { day: ["#7d93ae", "#adbfd3"], night: ["#263245", "#48566d"] },
  storm: { day: ["#35334f", "#57547b"], night: ["#15122a", "#342d54"] },
};

/** The gradient for the current conditions, by day or by night. */
export function skyBackground(code: number, isDay: boolean): string {
  const [top, bottom] = SKIES[skyOf(code)][isDay ? "day" : "night"];
  return `linear-gradient(165deg, ${top} 0%, ${bottom} 100%)`;
}

/** Sun and moon keep their colour, like the system weather widget; clouds, rain and snow are white. */
export function skyIconColor(code: number, isDay: boolean): string {
  return code <= 2 ? (isDay ? "#ffd60a" : "#f4efd2") : "#ffffff";
}

/** The tile's frame on the painted sky. */
export const SKY_TILE_STYLE = {
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18), 0 2px 8px rgba(0,0,0,0.25)",
  textShadow: "0 1px 2px rgba(0,0,0,0.18)",
} as const;
