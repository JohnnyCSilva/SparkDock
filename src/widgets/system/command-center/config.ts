import type { ToggleId } from "../controls/toggles";

export type CenterConfig = { toggles: ToggleId[]; display: string };
export const CENTER_DEFAULTS: CenterConfig = { toggles: ["dnd", "keepAwake"], display: "" };
