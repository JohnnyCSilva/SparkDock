import { useStored } from "../core/store";

export const useRadius = () => useStored("settings.radius", 16);

/** 16 preserves the theme's original proportions, including size-dependent tiles. */
export function radiusScale(radius: number): number {
  return Number.isFinite(radius) ? Math.min(32, Math.max(0, radius)) / 16 : 1;
}
