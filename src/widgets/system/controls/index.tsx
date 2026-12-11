import { Bell, BellRing, ChevronUp, Power, Volume2, type LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode, WheelEvent } from "react";
import { call, useService, useTopic } from "../../../core/backend";
import { defineWidget, type CardProps, type TileProps } from "../../../core/widget";
import { ui, useDockUi } from "../../../dock/ui";
import { clamp, cx, Ring, TileFrame } from "../../../ui";
import { useAudio } from "../../media/shared";
import { setVolume, useOptimistic, volumeIcon } from "../../media/volume";
import { SAMPLE_LIST, type NotificationList } from "../notifications/types";
import type { TrayList } from "../shared/types";
import { PANEL_WIDTH, PANELS, usePanel, type Panel, type PowerStatus } from "./shared";

/** Power status changes rarely (Windows Update finishing an install): look every 15 minutes. */
const POWER_REFRESH_MS = 15 * 60_000;

function ControlsTile({ instanceId, size, isSample }: TileProps) {
  const audio = useAudio(isSample);
  const out = audio?.output ?? null;
  const [volume, change] = useOptimistic(out?.volume, (v) => {
    if (!isSample) setVolume(v);
  });
  const vol = Math.round(volume ?? 0);
  const muted = Boolean(out?.muted);

  const live = useTopic<NotificationList>("system", "notifications", { enabled: !isSample });
  const list = isSample ? SAMPLE_LIST : live;
  const count = list?.access === "allowed" ? list.items.length : 0;

  const tray = useService<TrayList>("system", "tray_list", undefined, { enabled: !isSample });
  const power = useService<PowerStatus>("system", "power_status", undefined, { enabled: !isSample, refreshMs: POWER_REFRESH_MS });
  const updates = isSample ? false : Boolean(power.data?.updatesPending);

  const btn = Math.round(size * 0.74);
  const icon = Math.round(size * 0.38);
  const badge = Math.max(12, Math.round(size * 0.3));

  /** Opens that panel over its button; a second click on the same button closes it. */
  const open = (panel: Panel) => (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isSample) return;
    // Where Windows won't list the tray icons, its own "hidden icons" flyout opens instead.
    if (panel === "tray" && tray.data && !tray.data.supported) {
      call("system", "tray_overflow").catch(() => {});
      return;
    }
    const card = useDockUi.getState().card;
    if (card?.instanceId === instanceId && usePanel.getState().panel === panel) {
      useDockUi.setState({ card: null });
      return;
    }
    if (panel === "power") power.refresh();
    usePanel.setState({ panel });
    const r = e.currentTarget.getBoundingClientRect();
    ui.openCard(instanceId, { left: r.left, width: r.width });
  };

  const onWheel = (e: WheelEvent) => {
    // Scrolling over the volume button changes the volume instead of scrolling the dock.
    e.stopPropagation();
    if (!out || e.deltaY === 0 || isSample) return;
    const step = e.shiftKey ? 1 : 2;
    change(clamp(vol + (e.deltaY < 0 ? step : -step), 0, 100));
  };

  const VolIcon = volumeIcon(vol, muted || !out);

  return (
    // Clicks between the buttons open nothing: each button has its own panel.
    <div className="h-full w-full" onClick={(e) => e.stopPropagation()}>
      <TileFrame className="justify-between gap-[calc(var(--tile-h)*0.08)] px-[calc(var(--tile-h)*0.12)]" title="Controls">
        <Button size={btn} label={out ? `Volume ${muted ? "muted" : `${vol}%`}. Scroll to adjust.` : "Volume"} onClick={open("volume")} onWheel={onWheel} disabled={isSample}>
          <Ring value={muted || !out ? 0 : vol} size={Math.round(btn * 0.8)} color={muted ? "var(--g-bad)" : "var(--g-accent)"}>
            <VolIcon size={Math.round(icon * 0.78)} strokeWidth={2} className={muted ? "text-bad" : "text-fg"} />
          </Ring>
        </Button>
        <Button size={btn} label="Tray icons" icon={ChevronUp} iconSize={icon} onClick={open("tray")} disabled={isSample} />
        <Button size={btn} label={count > 0 ? `${count} notification${count === 1 ? "" : "s"}` : "Notifications"} icon={count > 0 ? BellRing : Bell} iconSize={icon} onClick={open("notifications")} disabled={isSample}>
          {count > 0 && (
            <span
              className="absolute grid place-items-center rounded-full bg-bad px-[3px] font-semibold text-white tabular-nums ring-2 ring-[var(--g-bar)]"
              style={{ top: btn * 0.06, right: btn * 0.06, minWidth: badge, height: badge, fontSize: Math.max(8.5, badge * 0.62), lineHeight: 1 }}
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
        <Button size={btn} label={updates ? "Power · updates are ready to install" : "Power"} icon={Power} iconSize={icon} onClick={open("power")} disabled={isSample}>
          {updates && <span className="absolute rounded-full bg-warn ring-2 ring-[var(--g-bar)]" style={{ top: btn * 0.12, right: btn * 0.12, width: badge * 0.62, height: badge * 0.62 }} />}
        </Button>
      </TileFrame>
    </div>
  );
}

function Button({
  size,
  label,
  icon: Icon,
  iconSize,
  onClick,
  onWheel,
  disabled,
  children,
}: {
  size: number;
  label: string;
  icon?: LucideIcon;
  iconSize?: number;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  onWheel?: (e: WheelEvent) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      className={cx("g-press relative grid shrink-0 place-items-center rounded-[22%] text-fg hover:bg-hover")}
      style={{ width: size, height: size }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      onWheel={onWheel}
    >
      {Icon && <Icon size={iconSize} strokeWidth={1.9} />}
      {children}
    </button>
  );
}

/** The card shows the panel of the button that opened it. */
function ControlsCard(props: CardProps) {
  const panel = usePanel((s) => s.panel);
  const Body = PANELS[panel];
  return <Body {...props} />;
}

export default defineWidget({
  id: "system.controls",
  name: "Controls",
  category: "System",
  description: "Volume, tray icons, notifications and power in one tile. Scroll over the volume to change it; Power shows when updates are waiting.",
  keywords: ["volume", "tray", "notifications", "power", "shut down", "restart", "sleep", "lock", "updates", "quick"],
  icon: Volume2,
  size: "l",
  Tile: ControlsTile,
  Card: ControlsCard,
  // Each panel keeps the width of the widget it comes from (read when the card opens).
  cardSize: {
    get width() {
      return PANEL_WIDTH[usePanel.getState().panel];
    },
  },
});
