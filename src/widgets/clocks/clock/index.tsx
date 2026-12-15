import { Clock } from "lucide-react";
import { defineWidget, lazyPart } from "../../../core/widget";
import { clockWidth } from "../ClockWidth";
import { ClockTile } from "./ClockTile";
import type { ClockConfig } from "./config";

export default defineWidget<ClockConfig>({
  id: "clocks.clock",
  name: "Clock",
  category: "Clocks",
  description: "Large digital time, optional seconds and date; click for a calendar.",
  keywords: ["time", "date", "calendar", "seconds"],
  icon: Clock,
  size: "m",
  Tile: ClockTile,
  Card: lazyPart(() => import("./ClockCard").then(m => m.ClockCard)),
  Editor: lazyPart(() => import("./ClockCard").then(m => m.ClockEditor)),
  width: clockWidth,
  cardSize: { width: 300 },
  defaultConfig: { format: "auto", seconds: "auto", showDate: true },
});
