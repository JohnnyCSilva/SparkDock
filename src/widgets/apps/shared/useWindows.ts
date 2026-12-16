import { useMemo } from "react";
import { peekTopic, useTopic, useTopicSelect } from "../../../core/backend";
import type { WindowInfo } from "../types";
import { parseBadge } from "./grouping";
import { sampleWindows } from "./sample";

const SAMPLE = sampleWindows();
const NONE: WindowInfo[] = [];

/** The open windows, live (Rust watches window events only while some tile listens). */
export function useWindows(isSample: boolean, enabled = true): WindowInfo[] | undefined {
  const live = useTopic<WindowInfo[]>("apps", "windows", { enabled: !isSample && enabled });
  if (isSample) return SAMPLE;
  return enabled ? live : NONE;
}

/**
 * What the dock draws from the windows, as one string: which windows, their app, state and badge,
 * but not the rest of their titles. A terminal or browser whose title ticks (a spinner, a timer,
 * "Loading...") many times a second then doesn't re-render the bar.
 */
function shapeOf(list: WindowInfo[] | undefined): string {
  if (!list) return "";
  return JSON.stringify(
    list.map((w) => [
      w.hwnd,
      w.pid,
      w.exe,
      w.aumid,
      w.appName,
      w.minimized,
      w.foreground,
      w.flashing,
      w.hung,
      parseBadge(w.title),
      // Explorer windows are matched to pinned folders by their title.
      w.exe?.toLowerCase().endsWith("\\explorer.exe") ? w.title : "",
      // A window without an app name is named after its title.
      w.appName ? "" : w.title,
    ]),
  );
}

/**
 * Like useWindows, but changes only when the windows' shape changes (see shapeOf). The titles in
 * it are those of that moment: read live titles with useWindows where they are shown (previews).
 */
export function useWindowsShape(isSample: boolean, enabled = true): WindowInfo[] | undefined {
  const shape = useTopicSelect("apps", "windows", shapeOf, { enabled: !isSample && enabled });
  return useMemo(() => {
    if (isSample) return SAMPLE;
    if (!enabled) return NONE;
    return shape ? peekTopic<WindowInfo[]>("apps", "windows") : undefined;
  }, [isSample, enabled, shape]);
}
