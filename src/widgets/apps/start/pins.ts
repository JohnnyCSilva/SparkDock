import { groupPins, movePin, removePin } from "../shared/grouping";
import { isGroup, type AppEntry, type Pin } from "../types";

// Keep the original string IDs. Folder membership is local to Start too.
export type SavedPin = string | { id: string; name: string; items: string[] };

export function resolvePins(saved: SavedPin[], apps: Map<string, AppEntry>): Pin[] {
  const pins: Pin[] = [];
  for (const p of saved) {
    if (typeof p === "string") {
      const app = apps.get(p);
      if (app) pins.push(app);
    } else {
      const items = p.items.flatMap(id => apps.get(id) ?? []);
      if (items.length) pins.push({ ...p, kind: "group", items });
    }
  }
  return pins;
}

export function savePins(pins: Pin[]): SavedPin[] {
  return pins.map(p => isGroup(p) ? { id: p.id, name: p.name, items: p.items.map(e => e.id) } : p.id);
}

export function place(pins: Pin[], source: Pin, target?: Pin, group = false, name?: string) {
  if (source.id === target?.id) return pins;
  let next = pins;
  let from = next.findIndex(p => p.id === source.id);
  if (from < 0) {
    // An app dragged from a folder or found via search must not be duplicated.
    next = [...removePin(next, source.id), source];
    from = next.length - 1;
  }
  if (!target) return movePin(next, from, next.length);
  let onto = next.findIndex(p => p.id === target.id);
  if (group && !isGroup(source)) {
    if (isGroup(target) && target.items.some(e => e.id === source.id)) return pins;
    if (onto < 0) {
      next = [...removePin(next, target.id), target];
      from = next.findIndex(p => p.id === source.id);
      onto = next.length - 1;
    }
    return groupPins(next, from, onto, name);
  }
  return onto < 0 ? pins : movePin(next, from, onto);
}
