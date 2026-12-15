import { useState } from "react";
import { BatteryMedium, ChevronLeft, ChevronRight, Power, Sun, Pencil, Volume2 } from "lucide-react";
import { describeError } from "../../../core/http";
import { useService } from "../../../core/backend";
import type { CardProps } from "../../../core/widget";
import { CardFrame, Slider, Toggle, cx } from "../../../ui";
import { useAudio } from "../../media/shared";
import { setVolume, useOptimistic } from "../../media/volume";
import { BrightnessCard, pickDisplay, useBrightness } from "../brightness";
import { PANELS } from "../controls/shared";
import { PowerMenu } from "../controls/PowerMenu";
import { ALL_TOGGLES, viewOf, type ToggleId } from "../controls/toggles";
import { useToggles } from "../controls/useToggles";
import { useBatteryView } from "../shared/battery";
import type { DisplayBrightness } from "../shared/types";

import { CENTER_DEFAULTS, type CenterConfig as Config } from "./config";
import { CenterIcon } from "./icon";
type Page = "wifi" | "bluetooth" | "volume" | "brightness" | "battery" | "power";
const extra = ALL_TOGGLES.filter(id => id !== "wifi" && id !== "bluetooth");

function selected(config: Config) {
  return extra.filter(id => Array.isArray(config.toggles) && config.toggles.includes(id));
}

export function CenterEditor({ config, setConfig }: CardProps<Config>) {
  const chosen = selected(config);
  const { state } = useToggles();
  return <CardFrame title="Command Center" subtitle="Quick controls" icon={CenterIcon}>
    {extra.map(id => {
      const v = viewOf(id, state, {});
      return <div key={id} className="flex items-center gap-2 py-1.5 text-xs">
        <v.icon size={16} /><span className="flex-1">{v.label}</span>
        <Toggle label={v.label} checked={chosen.includes(id)} onChange={on =>
          setConfig({ toggles: on ? [...chosen, id] : chosen.filter(item => item !== id) })} />
      </div>;
    })}
  </CardFrame>;
}

/** An embedded panel saves its own preferences inside its Controls instance. */
export function EmbeddedCenter({ config, setConfig, ...rest }: CardProps) {
  const own = { ...CENTER_DEFAULTS, ...(config.center as Partial<Config> | undefined) };
  return <CenterCard {...rest} config={own} setConfig={patch => setConfig({ center: { ...own, ...patch } })} embedded />;
}

export function CenterCard(props: CardProps<Config> & { embedded?: boolean }) {
  const [page, open] = useState<Page | "edit" | null>(null);
  if (!page) return <Overview {...props} open={open} />;
  const Body = page === "edit" || page === "brightness" || page === "power" ? null : PANELS[page];
  return <div className="flex min-h-0 flex-col">
    <button className="flex items-center gap-1 px-3 pt-3 text-xs text-accent" onClick={() => open(null)}>
      <ChevronLeft size={14} />Command Center
    </button>
    {page === "edit" && <CenterEditor {...props} />}
    {page === "brightness" && <BrightnessCard {...props} />}
    {page === "power" && <PowerMenu {...props} customizable={false} />}
    {Body && <Body {...props} />}
  </div>;
}

function Overview({ open, config, isSample, embedded }: CardProps<Config> & { embedded?: boolean; open: (page: Page | "edit") => void }) {
  const toggles = useToggles(!isSample);
  const out = useAudio(isSample)?.output;
  const [volume, changeVolume] = useOptimistic(out?.volume, setVolume);
  const displays = useService<DisplayBrightness[]>("system", "brightness_list", undefined, { enabled: !isSample });
  const display = pickDisplay(displays.data, config.display);
  const brightness = useBrightness(display);
  const { b } = useBatteryView(isSample);
  const levels = [
    { id: "volume", label: "Volume", icon: Volume2, value: volume, change: changeVolume },
    { id: "brightness", label: "Brightness", icon: Sun, value: brightness.value, change: brightness.change },
  ] as const;
  return <CardFrame title="Command Center" icon={CenterIcon} actions={
    <>
    {embedded && <button className="rounded-full bg-input p-2 hover:bg-hover" title="Quick controls" aria-label="Quick controls" onClick={() => open("edit")}><Pencil size={15} /></button>}
    <button className="rounded-full bg-input p-2 hover:bg-hover" title="Power" aria-label="Power" onClick={() => open("power")}><Power size={16} /></button>
    </>
  }>
    <div className="grid grid-cols-2 gap-2">
      {(["wifi", "bluetooth", ...selected(config)] as ToggleId[]).map(id => {
        const v = viewOf(id, toggles.state, toggles.override);
        const radio = id === "wifi" || id === "bluetooth";
        return <button key={id} disabled={!radio && (!v.available || !!toggles.busy || isSample)}
          className="flex items-center gap-2 rounded-xl bg-input p-2 text-left hover:bg-hover disabled:opacity-50"
          onClick={() => radio ? open(id) : void toggles.flip(id)}>
          <span className={cx("rounded-full p-2", v.on ? "bg-accent text-on-accent" : "bg-track")}><v.icon size={16} /></span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium">{v.label}</span>
            <span className="block truncate text-[11px] text-dim">{v.available ? v.sub : "Not available"}</span>
          </span>
        </button>;
      })}
    </div>
    {levels.map(level => <div key={level.id} className="mt-2 rounded-xl bg-input px-3 py-2">
      <button className="flex w-full items-center gap-2 text-xs" onClick={() => open(level.id)}>
        <level.icon size={15} />{level.label}
        <span className="ml-auto text-dim tabular-nums">{level.value == null ? "Not available" : Math.round(level.value) + "%"}</span>
        <ChevronRight size={13} />
      </button>
      {level.value != null && !isSample && <Slider className="mt-2" label={level.label} value={level.value} onChange={level.change} />}
    </div>)}
    <button className="mt-2 flex w-full items-center gap-2 rounded-xl bg-input p-3 text-xs hover:bg-hover" onClick={() => open("battery")}>
      <BatteryMedium size={16} />Battery
      <span className="ml-auto text-dim">{b?.percent != null ? b.percent + "%" : "—"}</span><ChevronRight size={13} />
    </button>
    {(brightness.error || toggles.note || toggles.error) && <p className="mt-2 text-xs text-dim">{brightness.error || toggles.note || describeError(toggles.error)}</p>}
  </CardFrame>;
}
