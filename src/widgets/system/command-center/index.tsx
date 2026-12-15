import { CenterIcon } from "./icon";
import { defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { CENTER_DEFAULTS, type CenterConfig as Config } from "./config";

function CenterTile({ size }: TileProps<Config>) {
  return (
    <TileFrame className="justify-center" title="Command Center">
      <CenterIcon size={size * 0.54} />
    </TileFrame>
  );
}

export default defineWidget<Config>({
  id: "system.command-center",
  name: "Command Center",
  category: "System",
  description: "Wi-Fi, Bluetooth, volume, brightness, battery and power in one menu.",
  keywords: ["controls", "wifi", "bluetooth", "volume", "brightness", "battery", "power"],
  icon: CenterIcon,
  size: "s",
  Tile: CenterTile,
  Card: lazyPart(() => import("./CenterCard").then(m => m.CenterCard)),
  Editor: lazyPart(() => import("./CenterCard").then(m => m.CenterEditor)),
  cardSize: { width: 350 },
  defaultConfig: CENTER_DEFAULTS,
});
