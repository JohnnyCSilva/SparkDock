import { radiusScale, useRadius } from "../../../appearance/radius";
import { Bell, BellRing, Pencil, Plug, Power, SlidersHorizontal, Sun, Moon, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode, type WheelEvent } from "react";
import { call, useService, useTopic } from "../../../core/backend";
import { defineWidget, type CardProps, type TileProps } from "../../../core/widget";
import { ui, useDockUi } from "../../../dock/ui";
import { clamp, cx, TileFrame } from "../../../ui";
import { useAudio } from "../../media/shared";
import { setVolume, useOptimistic, volumeIcon } from "../../media/volume";
import { SAMPLE_LIST, type NotificationList } from "../notifications/types";
import { viewOf, type ToggleId } from "./toggles";
import { Customize } from "./Customize";
import { useToggles } from "./useToggles";
import { batteryIcon, batteryTitle, useBatteryView } from "../shared/battery";
import { batteryColor } from "../shared/format";
import type { ThemeState, TrayList } from "../shared/types";
import {
  chosenButtons,
  controlInfo,
  DEFAULT_BUTTONS,
  isToggle,
  PANEL_WIDTH,
  PANELS,
  usePanel,
  type ControlId,
  type ControlsConfig,
  type Panel,
  type PowerStatus,
} from "./shared";

/** Power status changes rarely (Windows Update finishing an install): look every 15 minutes. */
const POWER_REFRESH_MS = 15 * 60_000;

/** Button, gap and padding as a share of the tile height; the tile is as wide as its buttons. */
const GAP = 0.08;
const PAD = 0.12;

export function controlsWidth(count: number, size: number): number {
  const n = Math.max(1, count);
  return size + (n - 1) * (size - 2 * Math.round(size * PAD) + Math.round(size * GAP));
}

interface Ctx {
  radius: number;
  indicator: ControlsConfig["indicator"];
  size: number;
  btn: number;
  icon: number;
  badge: number;
  /** False in the picker and while the Widgets panel is open (a click then customizes). */
  live: boolean;
  isSample: boolean;
  open: (panel: Panel, e: MouseEvent<HTMLButtonElement>) => void;
}

function ControlsTile({ instanceId, config, size, isSample }: TileProps<ControlsConfig>) {
  const buttons = isSample ? DEFAULT_BUTTONS : chosenButtons(config);
  const editing = useDockUi((s) => s.panel === "widgets");
  const live = !isSample && !editing;
  const anyToggle = buttons.some(isToggle);
  const toggles = useToggles(live && anyToggle);

  const open = useCallback(
    (panel: Panel, e: MouseEvent<HTMLButtonElement>) => {
      const card = useDockUi.getState().card;
      if (card?.instanceId === instanceId && !card.editing && usePanel.getState().panel === panel) {
        useDockUi.setState({ card: null });
        return;
      }
      usePanel.setState({ panel });
      const r = e.currentTarget.getBoundingClientRect();
      ui.openCard(instanceId, { left: r.left, width: r.width });
    },
    [instanceId],
  );

  const scale = radiusScale(useRadius()[0]);
  const ctx: Ctx = {
    size,
    btn: size - 2 * Math.round(size * PAD),
    radius: config.shape === "circle" ? size : config.shape === "square" ? 0 : Math.round(size * 0.18) * scale,
    indicator: config.indicator ?? "line",
    icon: Math.round(size * 0.36),
    badge: Math.max(12, Math.round(size * 0.3)),
    live,
    isSample,
    open,
  };
  const pad = Math.round(size * PAD);

  const pencil = Math.max(18, Math.round(size * 0.34));
  return (
    <div
      className="relative h-full"
      style={{ width: controlsWidth(buttons.length, size) }}
      onClick={(e) => {
        // Clicks between the buttons open nothing: each button has its own panel.
        if (live) e.stopPropagation();
      }}
    >
      <TileFrame padded={false} style={{ padding: pad - 1, gap: Math.round(size * GAP) }}>
        {buttons.map((id) => (
          <ControlButton key={id} id={id} ctx={ctx} toggles={toggles} />
        ))}
      </TileFrame>
      {/* While the Widgets panel is open: a pencil opens the button choice (this tile adapts). */}
      {editing && !isSample && (
        <button
          type="button"
          title="Choose the buttons"
          aria-label="Choose the buttons"
          className="g-press absolute top-0.5 right-0.5 z-10 grid place-items-center rounded-full bg-accent text-on-accent shadow-md ring-2 ring-[var(--g-bar)] hover:brightness-110"
          style={{ width: pencil, height: pencil }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            usePanel.setState({ panel: "customize" });
            const r = (e.currentTarget.parentElement ?? e.currentTarget).getBoundingClientRect();
            ui.openCard(instanceId, { left: r.left, width: r.width });
          }}
        >
          <Pencil size={Math.round(pencil * 0.52)} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
}

function ControlButton({ id, ctx, toggles }: { id: ControlId; ctx: Ctx; toggles: ReturnType<typeof useToggles> }) {
  if (isToggle(id)) return <ToggleButton id={id} ctx={ctx} toggles={toggles} />;
  switch (id) {
    case "commandCenter": {
      const info = controlInfo(id);
      return <Btn ctx={ctx} label={info.label} icon={info.icon} onClick={e => ctx.open(id, e)} />;
    }
    case "volume":
      return <VolumeButton ctx={ctx} />;
    case "battery":
      return <BatteryButton ctx={ctx} />;
    case "tray":
      return <TrayButton ctx={ctx} />;
    case "notifications":
      return <NotificationsButton ctx={ctx} />;
    case "power":
      return <PowerButton ctx={ctx} />;
    case "keyboard":
      return <KeyboardButton ctx={ctx} />;
    case "theme":
      return <ThemeButton ctx={ctx} />;
    case "showDesktop":
      return <SimpleButton ctx={ctx} id={id} run={() => call("system", "show_desktop")} />;
    case "screenshot":
      return <SimpleButton ctx={ctx} id={id} run={() => call("apps", "capture_region")} />;
    case "lock":
      return <SimpleButton ctx={ctx} id={id} run={() => call("system", "power_action", { action: "lock" })} />;
  }
}

/** One round button. While not live it passes clicks on to the dock (customize / picker). */
function Btn({
  ctx,
  label,
  icon: Icon,
  active,
  onClick,
  onWheel,
  children,
}: {
  ctx: Ctx;
  label: string;
  icon?: LucideIcon;
  active?: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  onWheel?: (e: WheelEvent) => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cx("g-press relative grid shrink-0 place-items-center",
        active && ctx.indicator === "fill" ? "bg-accent text-on-accent" :
        active && ctx.indicator === "color" ? "text-accent hover:bg-hover" :
        "bg-input text-fg hover:bg-hover")}
      style={{ width: ctx.btn, height: ctx.btn, borderRadius: ctx.radius }}
      onPointerDown={(e) => {
        if (ctx.live) e.stopPropagation();
      }}
      onClick={(e) => {
        if (!ctx.live) return;
        e.stopPropagation();
        onClick(e);
      }}
      onWheel={ctx.live ? onWheel : undefined}
    >
      {Icon && <Icon size={ctx.icon} strokeWidth={1.9} />}
      {active && (ctx.indicator === "line" || ctx.indicator === "dot") && (
        <span className="pointer-events-none absolute rounded-full bg-accent"
          style={{ bottom: "7%", width: ctx.indicator === "dot" ? "13%" : "36%", height: ctx.indicator === "dot" ? "13%" : "8%" }} />
      )}
      {children}
    </button>
  );
}

function Badge({ ctx, count }: { ctx: Ctx; count: number }) {
  return (
    <span
      className="absolute grid place-items-center rounded-full bg-bad px-[3px] font-semibold text-white tabular-nums ring-2 ring-[var(--g-bar)]"
      style={{ top: ctx.btn * 0.02, right: ctx.btn * 0.02, minWidth: ctx.badge, height: ctx.badge, fontSize: Math.max(8.5, ctx.badge * 0.62), lineHeight: 1 }}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function Dot({ ctx, className }: { ctx: Ctx; className: string }) {
  const d = Math.round(ctx.badge * 0.62);
  return <span className={cx("absolute rounded-full ring-2 ring-[var(--g-bar)]", className)} style={{ top: ctx.btn * 0.1, right: ctx.btn * 0.1, width: d, height: d }} />;
}

function VolumeButton({ ctx }: { ctx: Ctx }) {
  const audio = useAudio(ctx.isSample);
  const out = audio?.output ?? null;
  const [volume, change] = useOptimistic(out?.volume, (v) => {
    if (!ctx.isSample) setVolume(v);
  });
  const vol = Math.round(volume ?? 0);
  const muted = Boolean(out?.muted);
  const Icon = volumeIcon(vol, muted || !out);
  const onWheel = (e: WheelEvent) => {
    // Scrolling over the button changes the volume instead of scrolling the dock.
    e.stopPropagation();
    if (!out || e.deltaY === 0) return;
    const step = e.shiftKey ? 1 : 2;
    change(clamp(vol + (e.deltaY < 0 ? step : -step), 0, 100));
  };
  return (
    <Btn ctx={ctx} label={out ? `Volume ${muted ? "muted" : `${vol}%`}. Scroll to adjust.` : "Volume"} onClick={(e) => ctx.open("volume", e)} onWheel={onWheel}>
      <SquareLevel corner={ctx.radius} size={ctx.btn} value={muted || !out ? 0 : vol} color={muted ? "var(--g-bad)" : "var(--g-accent)"} />
      <Icon size={ctx.icon} strokeWidth={1.9} className={cx("relative", muted && "text-bad")} />
    </Btn>
  );
}

/** Like Volume: the button's border fills to the charge, coloured as the battery tiles. */
function BatteryButton({ ctx }: { ctx: Ctx }) {
  const { b } = useBatteryView(ctx.isSample);
  if (!b || !b.present) {
    return <Btn ctx={ctx} label={b ? "No battery: this PC is powered from the wall" : "Battery"} icon={Plug} active={b ? false : undefined} onClick={(e) => ctx.open("battery", e)} />;
  }
  const pct = b.percent ?? 0;
  const Icon = batteryIcon(b);
  const color = batteryColor(b.percent, b.charging);
  return (
    <Btn ctx={ctx} label={batteryTitle(b)} onClick={(e) => ctx.open("battery", e)}>
      <SquareLevel corner={ctx.radius} size={ctx.btn} value={pct} color={color} />
      <Icon size={ctx.icon} strokeWidth={1.9} className="relative" style={pct <= 15 && !b.charging ? { color } : undefined} />
    </Btn>
  );
}

function TrayButton({ ctx }: { ctx: Ctx }) {
  const tray = useService<TrayList>("system", "tray_list", undefined, { enabled: !ctx.isSample });
  const info = controlInfo("tray");
  return (
    <Btn
      ctx={ctx}
      label={info.label}
      icon={info.icon}
      onClick={(e) => {
        // Where Windows won't list the tray icons, its own "hidden icons" flyout opens instead.
        if (tray.data && !tray.data.supported) call("system", "tray_overflow").catch(() => {});
        else ctx.open("tray", e);
      }}
    />
  );
}

function NotificationsButton({ ctx }: { ctx: Ctx }) {
  const live = useTopic<NotificationList>("system", "notifications", { enabled: !ctx.isSample });
  const list = ctx.isSample ? SAMPLE_LIST : live;
  const count = list?.access === "allowed" ? list.items.length : 0;
  return (
    <Btn ctx={ctx} label={count > 0 ? `${count} notification${count === 1 ? "" : "s"}` : "Notifications"} icon={count > 0 ? BellRing : Bell} onClick={(e) => ctx.open("notifications", e)}>
      {count > 0 && <Badge ctx={ctx} count={count} />}
    </Btn>
  );
}

function PowerButton({ ctx }: { ctx: Ctx }) {
  const power = useService<PowerStatus>("system", "power_status", undefined, { enabled: !ctx.isSample, quietPoll: true, refreshMs: POWER_REFRESH_MS });
  const updates = !ctx.isSample && Boolean(power.data?.updatesPending);
  return (
    <Btn
      ctx={ctx}
      label={updates ? "Power · updates are ready to install" : "Power"}
      icon={Power}
      onClick={(e) => {
        power.refresh();
        ctx.open("power", e);
      }}
    >
      {updates && <Dot ctx={ctx} className="bg-warn" />}
    </Btn>
  );
}

function ToggleButton({ id, ctx, toggles }: { id: ToggleId; ctx: Ctx; toggles: ReturnType<typeof useToggles> }) {
  const v = viewOf(id, toggles.state, toggles.override);
  const known = Boolean(toggles.state);
  return (
    <Btn ctx={ctx} label={known ? `${v.label}: ${v.sub}` : v.label} icon={v.icon}
      active={v.action ? undefined : v.on}
      // Wi-Fi and Bluetooth open their list (with the on/off switch); the rest flip.
      onClick={(e) => (id === "wifi" || id === "bluetooth" ? ctx.open(id, e) : void toggles.flip(id))}
    >
      {v.warn && <Dot ctx={ctx} className="bg-warn" />}
      {toggles.busy === id && <span className="absolute inset-0 animate-pulse rounded-[22%] bg-accent/10" />}
    </Btn>
  );
}

function KeyboardButton({ ctx }: { ctx: Ctx }) {
  const svc = useService<boolean>("system", "keyboard_state", undefined, { quietPoll: true, refreshMs: 3000, enabled: ctx.live });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (svc.data !== undefined) setOpen(svc.data);
  }, [svc.data, svc.updatedAt]);
  const info = controlInfo("keyboard");
  return (
    <Btn
      ctx={ctx}
      label={open ? "On-screen keyboard showing · click to hide" : "Show the on-screen keyboard"}
      icon={info.icon}
      active={open}
      onClick={() =>
        void call<boolean>("system", "keyboard_toggle")
          .then((now) => setOpen(!!now))
          .catch(() => {})
          .finally(() => setTimeout(svc.refresh, 800))
      }
    />
  );
}

function ThemeButton({ ctx }: { ctx: Ctx }) {
  const svc = useService<ThemeState>("system", "theme_get", undefined, { quietPoll: true, refreshMs: 15_000, enabled: ctx.live });
  const [light, setLight] = useState<boolean | null>(null);
  useEffect(() => {
    if (svc.data) setLight(svc.data.appsLight);
  }, [svc.data]);
  return (
    <Btn
      ctx={ctx}
      label={light === null ? "Light / dark mode" : light ? "Using light mode · click to go dark" : "Using dark mode · click to go light"}
      active={light ?? undefined}
      icon={light ? Sun : Moon}
      onClick={() => {
        if (light === null) return;
        const next = !light;
        setLight(next);
        call<ThemeState>("system", "theme_set", { light: next })
          .then((t) => t && setLight(t.appsLight))
          .catch(() => setLight(!next))
          .finally(svc.refresh);
      }}
    />
  );
}

function SimpleButton({ ctx, id, run }: { ctx: Ctx; id: ControlId; run: () => Promise<unknown> }) {
  const info = controlInfo(id);
  return <Btn ctx={ctx} label={info.label} icon={info.icon} onClick={() => void run().catch(() => {})} />;
}

/** The card shows the panel of the button that opened it (or the button choice). */
function ControlsCard(props: CardProps<ControlsConfig>) {
  const panel = usePanel((s) => s.panel);
  const Body = PANELS[panel] as React.ComponentType<CardProps<ControlsConfig>>;
  return <Body {...props} />;
}

export default defineWidget<ControlsConfig>({
  id: "system.controls",
  name: "Controls",
  category: "System",
  description: "Your choice of buttons in one tile: volume, tray, notifications, power, Wi-Fi, Bluetooth, do not disturb, keyboard and more. It grows with each button.",
  keywords: ["command center", "volume", "tray", "notifications", "power", "shut down", "restart", "wifi", "bluetooth", "do not disturb", "keyboard", "lock", "updates", "quick"],
  icon: SlidersHorizontal,
  size: "l",
  fit: "content",
  Tile: ControlsTile,
  Card: ControlsCard,
  Editor: Customize,
  // Each panel keeps the width of the widget it comes from (read when the card opens).
  cardSize: {
    get width() {
      return PANEL_WIDTH[usePanel.getState().panel];
    },
  },
  defaultConfig: { buttons: DEFAULT_BUTTONS, shape: "rounded", indicator: "line" },
});

/** The button's own rounded square as a level: the border fills clockwise to `value` %. */
function SquareLevel({ size, value, color, corner }: { corner: number; size: number; value: number; color: string }) {
  const stroke = Math.max(2, Math.round(size * 0.07));
  const inner = size - stroke;
  const radius = Math.max(0, corner - stroke / 2);
  const rect = { x: stroke / 2, y: stroke / 2, width: inner, height: inner, rx: radius, ry: radius, fill: "none", strokeWidth: stroke, pathLength: 100 };
  return (
    <svg className="pointer-events-none absolute inset-0" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <rect {...rect} stroke="var(--g-track)" />
      {value > 0 && (
        <rect {...rect} stroke={color} strokeLinecap="round" strokeDasharray={`${Math.min(100, value)} 100`} style={{ transition: "stroke-dasharray 150ms ease-out" }} />
      )}
    </svg>
  );
}
