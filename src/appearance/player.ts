import type { CSSProperties } from "react";
import { useSettings } from "../core/store";
import { useAppearancePrefs, type AppearancePrefs } from "../settings/keys";
import type { NowPlaying } from "../widgets/media/types";
import { fitAccent, textOn } from "./color";
import { isLightTheme } from "./themes";

export const PLAYER_IDS = new Set(["media.nowplaying", "media.bar", "media.compact", "media.mini"]);

export function playerColour(np: NowPlaying | undefined) {
  return np?.active && np.accent && /^#[0-9a-f]{6}$/i.test(np.accent) ? np.accent : undefined;
}

export function tileTint(prefs: AppearancePrefs, legacy: boolean) {
  return prefs.playerColour === undefined ? legacy : prefs.playerColour && prefs.playerTile;
}

export function menuTint(prefs: AppearancePrefs) {
  return prefs.playerColour === true && prefs.playerMenu;
}

export function menuBackground(colour: string, gradient: boolean): string {
  const tint = (amount: number) => `color-mix(in srgb, ${colour} ${amount}%, var(--g-card))`;
  return gradient ? `linear-gradient(155deg, ${tint(42)}, ${tint(14)} 65%, var(--g-card))` : tint(24);
}

export function usePlayerMenuStyle(np: NowPlaying | undefined): CSSProperties | undefined {
  const prefs = useAppearancePrefs();
  const theme = useSettings((s) => s.theme);
  const colour = playerColour(np);
  if (!menuTint(prefs) || !colour) return;
  const accent = fitAccent(colour, isLightTheme(theme, prefs.widgetStyle));
  return {
    background: menuBackground(colour, prefs.playerGradient),
    ["--g-accent" as string]: accent,
    ["--g-on-accent" as string]: textOn(accent),
  };
}
