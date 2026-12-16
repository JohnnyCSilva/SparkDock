import type { AppEntry } from "../types";

export function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

const categories: [string, RegExp][] = [
  ["Communication", /teams|outlook|mail|correio|discord|telegram|slack|zoom|whatsapp|skype/],
  ["Web browsers", /chrome|edge\b|firefox|opera|brave|vivaldi/],
  ["Media", /music|musica|spotify|vlc|video|photo|foto|paint|media|camera|figma|adobe/],
  ["Games", /steam|games|jogos|xbox|minecraft|epic|gog galaxy/],
  ["Productivity", /word|excel|office|powerpoint|notion|obsidian|notes|notas|code|studio|calendar|agenda|onenote/],
];

export function indexApps(entries: AppEntry[]) {
  return Array.from(new Map(entries.map(e => [e.id, e])).values(), entry => {
    const name = fold(entry.name);
    return { entry, name, category: categories.find(([, pattern]) => pattern.test(name))?.[0] ?? "Other apps" };
  });
}

export function search(index: ReturnType<typeof indexApps>, query: string, category: string) {
  const q = fold(query);
  const words = q.split(/\s+/);
  const results = index.filter(row => q ? words.every(word => row.name.includes(word)) : !category || category === row.category);
  if (q) results.sort((a, b) => Number(b.name.startsWith(q)) - Number(a.name.startsWith(q)));
  return results.map(r => r.entry);
}

/** Insert new apps at the drop point. Existing pins swap into the target slot. */
export function place(pins: string[], id: string, target?: string): string[] {
  if (id === target) return pins;
  const next = pins.filter(p => p !== id);
  const at = target ? pins.indexOf(target) : -1;
  next.splice(at < 0 ? next.length : at, 0, id);
  return next;
}
