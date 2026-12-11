/**
 * Interface language: English (the source text) or Portuguese (Portugal).
 *
 * The UI is written in English. In Portuguese, `dom.ts` swaps every English text node and the
 * title / aria-label / placeholder / alt attributes it finds in the dictionary (`pt.ts`, keyed by
 * the English text) as the page renders, so widgets need no changes. Anything missing from the
 * dictionary simply stays in English. User content (notifications, song titles, ...) sits under
 * `translate="no"` and is never touched. Code that builds a string outside the DOM uses `t()`.
 *
 * The choice lives in the store ("settings.language"); with none saved, Windows' display
 * language decides. Changing it reloads the page.
 */
import { call, isTauri } from "../backend";
import { getStored } from "../store";

export type Lang = "pt" | "en";
/** A text with values inside: the replacement uses $1..$n, or a function that gets them. */
export type Pattern = readonly [RegExp, string | ((t: (en: string) => string, ...parts: string[]) => string)];
export const LANGUAGE_KEY = "settings.language";

let dictionary: Map<string, string> | null = null;
let patterns: ReadonlyArray<Pattern> = [];

/** The saved language, or the system's (Portuguese when Windows is in Portuguese). */
export function currentLanguage(): Lang {
  // Browser preview: ?lang=pt / ?lang=en.
  const param = !isTauri && typeof location !== "undefined" ? new URLSearchParams(location.search).get("lang") : null;
  if (param === "pt" || param === "en") return param;
  const saved = getStored<Lang | null>(LANGUAGE_KEY, null);
  if (saved === "pt" || saved === "en") return saved;
  return typeof navigator !== "undefined" && /^pt\b/i.test(navigator.language) ? "pt" : "en";
}

/** Saves the language and reloads the page so every text is redrawn in it. */
export async function setLanguage(lang: Lang): Promise<void> {
  await call("store", "set", { key: LANGUAGE_KEY, value: lang }).catch(() => {});
  location.reload();
}

/** The Portuguese for an English UI text (the text itself in English or when unknown). */
export function t(en: string): string {
  if (!dictionary) return en;
  const key = en.trim();
  const hit = dictionary.get(key);
  if (hit !== undefined) return key === en ? hit : en.replace(key, hit);
  for (const [re, to] of patterns) {
    const m = re.exec(key);
    if (!m) continue;
    // A string uses $1..$n; a function gets the captures and may translate them with `t`.
    const next = typeof to === "string" ? key.replace(re, to) : to(t, ...m.slice(1));
    return en.replace(key, next);
  }
  return en;
}

/** Start-up (after the store has loaded): loads the dictionary and starts translating. */
export async function startTranslation(): Promise<void> {
  const lang = currentLanguage();
  document.documentElement.lang = lang === "pt" ? "pt-PT" : "en";
  if (lang !== "pt") return;
  const pt = await import("./pt");
  dictionary = new Map(Object.entries(pt.PT));
  patterns = pt.PT_PATTERNS;
  const { installTranslator } = await import("./dom");
  installTranslator(t);
}
