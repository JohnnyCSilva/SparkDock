import { createLucideIcon } from "lucide-react";

export const CenterIcon = createLucideIcon("CommandCenter", [
  ["rect", { key: "top", x: 2, y: 2, width: 20, height: 8, rx: 4, fill: "currentColor", stroke: "none" }],
  ["circle", { key: "right", cx: 17.5, cy: 6, r: 2.7, fill: "var(--g-accent)", stroke: "none" }],
  ["rect", { key: "bottom", x: 2.8, y: 14, width: 18.4, height: 7.3, rx: 3.65 }],
  ["circle", { key: "left", cx: 7, cy: 17.65, r: 2.25, fill: "currentColor", stroke: "none" }],
]);
