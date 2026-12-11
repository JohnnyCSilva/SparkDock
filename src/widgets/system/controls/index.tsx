import { Bell, BellRing, Power, SlidersHorizontal, Sun, Moon, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode, type WheelEvent } from "react";
import { call, useService, useTopic } from "../../../core/backend";
import { defineWidget, type CardProps, type TileProps } from "../../../core/widget";
import { ui, useDockUi } from "../../../dock/ui";
import { clamp, cx, Ring, TileFrame } from "../../../ui";
import { useAudio } from "../../media/shared";
import { setVolume, useOptimistic, volumeIcon } from "../../media/volume";
import { SAMPLE_LIST, type NotificationList } from "../notifications/types";
import { viewOf, type ToggleId } from "../quick-toggles/toggles";
import { useToggles } from "../quick-toggles/useToggles";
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
const BTN = 0.66;
const GAP = 0.08;
const PAD = 0.1;

export function controlsWidth(count: number, size: number): number {
  const n = Math.max(1, count);
  return Math.round(n * size * BTN + (n - 1) * size * GAP + 2 * size * PAD);
}

interface Ctx {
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
      if (card?.instanceId === instanceId && usePanel.getState().panel === panel) {
        useDockUi.setState({ card: null });
        return;
      }
      usePanel.setState({ panel });
      const r = e.currentTarget.getBoundingClientRect();
      ui.openCard(instanceId, { left: r.left, width: r.width });
    },
    [instanceId],
  );

  const ctx: Ctx = {
    size,
    btn: Math.round(size * BTN),
    icon: Math.round(size * 0.36),
    badge: Math.max(12, Math.round(size * 0.3)),
    live,
    isSample,
    open,
  };
  const pad = Math.round(size * PAD);

  return (
    <div
      className="h-full"
      style={{ width: controlsWidth(buttons.length, size) }}
      onClickCapture={() => {
        // While the Widgets panel is open, a click on the tile opens the button choice.
        if (editing && !isSample) usePanel.setState({ panel: "customize" });
      }}
      onClick={(e) => {
        // Clicks between the buttons open nothing: each button has its own panel.
        if (live) e.stopPropagation();
      }}
    >
      <TileFrame padded={false} style={{ paddingInline: pad, gap: Math.round(size * GAP) }} title={live ? undefined : "Controls · click to choose the buttons"}>
        {buttons.map((id) => (
          <ControlButton key={id} id={id} ctx={ctx} toggles={toggles} />
        ))}
      </TileFrame>
    </div>
  );
}

function ControlButton({ id, ctx, toggles }: { id: ControlId; ctx: Ctx; toggles: ReturnType<typeof useToggles> }) {
  if (isToggle(id)) return <ToggleButton id={id} ctx={ctx} toggles={toggles} />;
  switch (id) {
    case "volume":
      return <VolumeButton ctx={ctx} />;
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
      className={cx("g-press relative grid shrink-0 place-items-center rounded-[22%]", active ? "bg-accent/18 text-accent hover:bg-accent/25" : "text-fg hover:bg-hover")}
      style={{ width: ctx.btn, height: ctx.btn }}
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
      <Ring value={muted || !out ? 0 : vol} size={Math.round(ctx.btn * 0.82)} color={muted ? "var(--g-bad)" : "var(--g-accent)"}>
        <Icon size={Math.round(ctx.icon * 0.8)} strokeWidth={2} className={muted ? "text-bad" : "text-fg"} />
      </Ring>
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
  const power = useService<PowerStatus>("system", "power_status", undefined, { enabled: !ctx.isSample, refreshMs: POWER_REFRESH_MS });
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
    <Btn ctx={ctx} label={known ? `${v.label}: ${v.sub}` : v.label} icon={v.icon} active={!v.action && v.on} onClick={() => void toggles.flip(id)}>
      {v.warn && <Dot ctx={ctx} className="bg-warn" />}
      {toggles.busy === id && <span className="absolute inset-0 animate-pulse rounded-[22%] bg-accent/10" />}
    </Btn>
  );
}

function KeyboardButton({ ctx }: { ctx: Ctx }) {
  const svc = useService<boolean>("system", "keyboard_state", undefined, { refreshMs: 3000, enabled: ctx.live });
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
  const svc = useService<ThemeState>("system", "theme_get", undefined, { refreshMs: 15_000, enabled: ctx.live });
  const [light, setLight] = useState<boolean | null>(null);
  useEffect(() => {
    if (svc.data) setLight(svc.data.appsLight);
  }, [svc.data]);
  return (
    <Btn
      ctx={ctx}
      label={light === null ? "Light / dark mode" : light ? "Using light mode · click to go dark" : "Using dark mode · click to go light"}
      icon={light ? Sun : Moon}
      onClick={() => {
        if (light === null) return;
        const next = !light;
        setLight(next);
        call<ThemeState>("system", "theme_set", { light: next })
          .then((t) => t && setLight(t.appsLight))
          .catch(() => setLight(!next));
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
  keywords: ["volume", "tray", "notifications", "power", "shut down", "restart", "wifi", "bluetooth", "do not disturb", "keyboard", "lock", "updates", "quick"],
  icon: SlidersHorizontal,
  size: "l",
  fit: "content",
  Tile: ControlsTile,
  Card: ControlsCard,
  // Each panel keeps the width of the widget it comes from (read when the card opens).
  cardSize: {
    get width() {
      return PANEL_WIDTH[usePanel.getState().panel];
    },
  },
  defaultConfig: { buttons: DEFAULT_BUTTONS },
});
