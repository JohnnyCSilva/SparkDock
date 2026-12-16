/**
 * Dev builds only (`npm run tauri dev`): counts how often each tile re-renders and writes one line
 * to the SparkDock log every 10 s while something rendered ("tile renders (10 s): ..."), so a tile
 * that re-renders without reason shows up by name. Production builds never load React's profiler.
 */
import type { ProfilerOnRenderCallback } from "react";
import { call } from "../core/backend";

const counts = new Map<string, { n: number; ms: number }>();
let timer: ReturnType<typeof setInterval> | undefined;

function flush() {
  if (counts.size === 0) return;
  const parts = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([id, c]) => `${id}=${c.n}x/${c.ms.toFixed(1)}ms`);
  counts.clear();
  call("app", "log", { level: "info", message: `tile renders (10 s): ${parts.join(" ")}` }).catch(() => {});
}

export const onTileRender: ProfilerOnRenderCallback = (id, _phase, actualDuration) => {
  const c = counts.get(id) ?? { n: 0, ms: 0 };
  c.n += 1;
  c.ms += actualDuration;
  counts.set(id, c);
  timer ??= setInterval(flush, 10_000);
};
