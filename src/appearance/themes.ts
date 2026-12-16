/** The themes: names for the gallery, light/dark, and the live-glass look of each. */
import type { ThemeId } from "../core/store";

/** How the WebGL glass bends and frosts what is behind the dock (CSS px unless noted). */
export interface GlassLook {
  /** Draw the bar's own glass (false for Clear: only the widgets are glass). */
  bar: boolean;
  /** How far the edge refraction reaches outward. */
  bend: number;
  /** Width of the curved rim zone where the bending happens. */
  bevel: number;
  /** Frost blur radius. */
  frost: number;
  /** Chromatic dispersion at the rim, 0-1. */
  dispersion: number;
  /** Specular rim highlight, 0-1. */
  rim: number;
  saturation: number;
  brightness: number;
  /** Glass widgets inside the bar: their own smaller lens and rim. */
  tileBend: number;
  tileRim: number;
  /** Frost inside glass widgets (more than the bar, so their text stays readable). */
  tileFrost: number;
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  blurb: string;
  light: boolean;
  /** null = no live glass (solid themes). */
  glass: GlassLook | null;
}

const LIQUID: GlassLook = {
  bar: true, bend: 14, bevel: 19, frost: 4, dispersion: 0.26, rim: 0.86,
  saturation: 1.32, brightness: 0.94, tileBend: 4, tileRim: 0.42, tileFrost: 8,
};
const LIGHT_LIQUID: GlassLook = { ...LIQUID, brightness: 1.09, saturation: 1.24, frost: 5, tileFrost: 10 };
const CLEAR_FROSTED: GlassLook = { bar: false, bend: 0, bevel: 0, frost: 7, dispersion: 0.3, rim: 0, saturation: 1.35, brightness: 1.02, tileBend: 7, tileRim: 0.85, tileFrost: 9 };

// Keep the stored IDs for older docks and imported settings.
export const THEMES: ThemeMeta[] = [
  { id: "white", name: "White", blurb: "Opaque light bar, no glass.", light: true, glass: null },
  { id: "graphite", name: "Graphite", blurb: "Dark rounded tiles with a soft sheen and a fine light rim.", light: false, glass: null },
  { id: "black", name: "Black", blurb: "Opaque dark bar, no glass.", light: false, glass: null },
  { id: "glass", name: "macOS", blurb: "See-through glass with refracted edges.", light: false, glass: LIQUID },
  { id: "clear", name: "Clear", blurb: "Widgets float with no bar behind them.", light: false, glass: null },
];

export function macGlassStrength(look: GlassLook, percent: number): GlassLook {
  const amount = Math.max(0, Math.min(100, percent)) / 100;
  return {
    ...look,
    frost: look.frost * 5 * amount,
    tileFrost: look.tileFrost * 3 * amount,
    bend: look.bend * amount * 1.6,
    tileBend: look.tileBend * amount * 1.6,
    rim: look.rim * amount * 1.8,
    tileRim: look.tileRim * amount * 1.8,
    saturation: 1 + (look.saturation - 1) * amount * 1.6,
  };
}

export function galleryId(id: ThemeId): ThemeId {
  return id === "midnight" || id === "ios-glass" ? "glass" : id;
}

export function themeMeta(id: ThemeId): ThemeMeta {
  const theme = THEMES.find((t) => t.id === galleryId(id)) ?? THEMES[0];
  return id === "ios-glass" ? { ...theme, id, light: true, glass: LIGHT_LIQUID } : theme;
}

/** The glass look for a theme + Clear widget style, or null when nothing is glass. */
export function glassLook(id: ThemeId, widgetStyle: string): GlassLook | null {
  if (id === "clear") return widgetStyle === "frosted" ? CLEAR_FROSTED : null;
  return themeMeta(id).glass;
}

/** Is the theme light (dark text) as a whole? Clear follows its widget style. */
export function isLightTheme(id: ThemeId, widgetStyle: string): boolean {
  if (id === "clear") return widgetStyle === "white";
  return themeMeta(id).light;
}

export const ACCENTS: Array<{ name: string; value: string }> = [
  { name: "Blue", value: "#0a84ff" },
  { name: "Indigo", value: "#5e5ce6" },
  { name: "Purple", value: "#bf5af2" },
  { name: "Pink", value: "#ff375f" },
  { name: "Red", value: "#ff453a" },
  { name: "Orange", value: "#ff9f0a" },
  { name: "Yellow", value: "#ffd60a" },
  { name: "Green", value: "#30d158" },
  { name: "Mint", value: "#63e6be" },
  { name: "Teal", value: "#40c8e0" },
  { name: "Graphite", value: "#8e8e93" },
];
