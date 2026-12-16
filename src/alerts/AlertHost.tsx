import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Bell, Reply, X } from "lucide-react";
import { useStripThickness } from "../dock/fit";
import { useDock } from "../dock/layout";
import { POPOVER_GAP, useOverlaySize } from "../dock/overlay";
import { useDockUi } from "../dock/ui";
import { cx } from "../ui/cx";
import { useStored } from "../core/store";
import { dismissAlert, TOAST_SECONDS, TOAST_SECONDS_KEY, toastSeconds, useAlerts, type Alert } from "./alerts";

/** SparkDock's own alerts stay at least this long (longer if app notifications are set longer). */
const AUTO_HIDE_MS = 9000;

/** Only one host renders, even if the shell also mounts one. */
let owners = 0;

/** The toast stack centred above the dock. Mounted automatically (see `mountAlertHost`). */
export function AlertHost() {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    if (owners > 0) return;
    owners++;
    setOwner(true);
    return () => {
      owners--;
    };
  }, []);
  const shown = useAlerts((s) => s.shown);
  if (!owner || shown.length === 0) return null;
  return <Stack alerts={shown} />;
}

function Stack({ alerts }: { alerts: Alert[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const edge = useDock((s) => s.edge);
  const thickness = useStripThickness();
  // Auto-hidden or under a full-screen app: the toasts sit at the screen edge on their own.
  const hidden = useDockUi((s) => s.hidden);
  useOverlaySize("alerts", ref);
  // The stack rests at the screen edge and is lifted above the bar with a transform, so it glides
  // up and down with the dock (same timing as .g-dock-slide) instead of jumping.
  const lift = hidden ? 0 : Math.max(0, thickness - POPOVER_GAP);
  return (
    <div
      ref={ref}
      data-sparkdock-panel="alerts"
      className={cx(
        "g-toast-stack pointer-events-auto fixed left-1/2 z-40 flex -translate-x-1/2 max-w-[calc(100vw-24px)]",
        alerts.every((a) => a.compact) ? "w-max" : "w-[380px]",
        edge === "bottom" ? "flex-col-reverse" : "flex-col",
      )}
      style={{ [edge === "bottom" ? "bottom" : "top"]: POPOVER_GAP * 2, transform: `translateY(${edge === "bottom" ? -lift : lift}px)` }}
      role="status"
      aria-live="polite"
    >
      {[...alerts].reverse().map((a) => (
        // Each toast sits in a row that folds to nothing as it leaves, so the others close up smoothly.
        <div key={a.id} className="g-toast-slot" data-leaving={a.leaving ? "" : undefined}>
          <div className="min-h-0 min-w-0 py-1">
            <Toast alert={a} edge={edge} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Toast({ alert, edge }: { alert: Alert; edge: "top" | "bottom" }) {
  const [hover, setHover] = useState(false);
  // App notifications stay as long as Settings > Notifications says (hovering keeps them).
  const [seconds] = useStored<number>(TOAST_SECONDS_KEY, TOAST_SECONDS.fallback);
  const appMs = toastSeconds(seconds) * 1000;
  useEffect(() => {
    if (alert.sticky || hover || alert.leaving) return;
    const t = setTimeout(() => dismissAlert(alert.id), alert.source || alert.compact ? appMs : Math.max(AUTO_HIDE_MS, appMs));
    return () => clearTimeout(t);
  }, [alert.id, alert.sticky, alert.source, alert.compact, alert.leaving, hover, appMs]);
  if (alert.source) return <NotificationToast alert={alert} edge={edge} onHover={setHover} />;
  const Icon = alert.icon ?? Bell;
  if (alert.compact) {
    return (
      <button
        type="button"
        className={cx("g-panel mx-auto flex h-11 w-fit max-w-full items-center gap-2.5 px-4 text-[13px] text-fg", popClass(edge, alert.leaving))}
        style={{ borderRadius: "calc(22px * var(--g-radius-scale))" }}
        onClick={() => dismissAlert(alert.id)}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
      >
        <Icon size={21} className={cx("shrink-0", alert.compact === "good" ? "text-good" : "text-accent")} />
        <span className="shrink-0 font-semibold">{alert.title}</span>
        {alert.body && (
          <span translate="no" className="max-w-[200px] truncate font-medium text-dim tabular-nums">
            {alert.body}
          </span>
        )}
      </button>
    );
  }
  return (
    <div
      className={cx("g-panel flex gap-3 p-3 text-fg", popClass(edge, alert.leaving))}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent">
        <Icon size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-[13px] leading-snug font-semibold">{alert.title}</div>
          <button type="button" aria-label="Dismiss" className="g-press -mt-0.5 -mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-dim hover:bg-hover hover:text-fg" onClick={() => dismissAlert(alert.id)}>
            <X size={14} />
          </button>
        </div>
        {alert.body && <div className="mt-0.5 text-[12px] leading-snug text-dim">{alert.body}</div>}
        {alert.actions && alert.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {alert.actions.map((act) => (
              <button
                key={act.label}
                type="button"
                className={cx("g-press h-7 rounded-lg px-2.5 text-[12px] font-medium", act.primary ? "bg-accent text-on-accent hover:brightness-110" : "bg-input text-fg hover:bg-hover")}
                onClick={() => {
                  dismissAlert(alert.id);
                  act.run();
                }}
              >
                {act.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Slides in from the dock, or (leaving) fades back towards it. */
function popClass(edge: "top" | "bottom", leaving?: boolean): string {
  if (leaving) return edge === "bottom" ? "g-toast-out-down" : "g-toast-out-up";
  return edge === "bottom" ? "g-pop-up" : "g-pop-down";
}

let mounted = false;

/** Renders the alert host in its own root next to the dock (idempotent). */
export function mountAlertHost(): void {
  if (mounted || typeof document === "undefined") return;
  mounted = true;
  const start = () => {
    const el = document.createElement("div");
    el.id = "sparkdock-alerts";
    document.body.appendChild(el);
    createRoot(el).render(<AlertHost />);
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
}

/** "now", "2m", "1h": how long ago the notification came in. */
function since(at: number, now: number): string {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
}

/**
 * An app's notification, iOS style: a big rounded card with the sender's photo (or the app's
 * logo), name and text. Clicking it opens the notification; its buttons slide in on hover.
 */
function NotificationToast({ alert, edge, onHover }: { alert: Alert; edge: "top" | "bottom"; onHover: (h: boolean) => void }) {
  const [hover, setHover] = useState(false);
  const clear = alert.actions?.find((act) => act.label === "Clear");
  const actions = alert.actions?.filter((act) => act !== clear);
  const enter = (h: boolean) => {
    setHover(h);
    onHover(h);
  };
  return (
    <div
      className={cx("g-panel cursor-default rounded-[28px] p-3.5 text-fg", popClass(edge, alert.leaving))}
      onPointerEnter={() => enter(true)}
      onPointerLeave={() => enter(false)}
    >
      <div className="relative flex items-center gap-3">
        {alert.open && (
          <button
            type="button"
            className="absolute inset-0 z-10 rounded-xl"
            aria-label={alert.title}
            onClick={() => {
              dismissAlert(alert.id);
              alert.open?.();
            }}
          />
        )}
        <Avatar image={alert.image} logo={alert.logo} name={alert.source ?? ""} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <div translate="no" className="min-w-0 flex-1 truncate text-[15px] leading-tight font-semibold">{alert.title}</div>
            <div className="shrink-0 text-[12px] text-faint">{since(alert.at, Date.now())}</div>
            <button
              type="button"
              aria-label={clear?.label ?? "Dismiss"}
              title={clear?.label ?? "Dismiss"}
              className="g-press relative z-20 -my-0.5 -mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-full text-dim hover:bg-hover hover:text-fg"
              onClick={() => {
                dismissAlert(alert.id);
                clear?.run();
              }}
            >
              <X size={14} />
            </button>
          </div>
          {alert.body && <div translate="no" className="mt-0.5 line-clamp-2 text-[14px] leading-snug whitespace-pre-line text-dim">{alert.body}</div>}
        </div>
      </div>
      {actions && actions.length > 0 && (
        <div className={cx("grid transition-[grid-template-rows,opacity] duration-200 ease-out", hover ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
          <div className="overflow-hidden">
            <div className="ml-[60px] flex items-center gap-1 pt-1.5">
              {actions.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  tabIndex={hover ? 0 : -1}
                  aria-label={act.label}
                  title={act.label}
                  className={cx("g-press flex h-7 items-center justify-center gap-1.5 rounded-[14px] text-[12px] font-medium", act.primary ? "bg-accent/10 px-3 text-accent hover:bg-accent/20" : "px-2 text-dim hover:bg-hover")}
                  onClick={() => {
                    dismissAlert(alert.id);
                    act.run();
                  }}
                >
                  {act.label === "Reply" && <Reply size={14} />}
                  {act.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The sender's photo with the app's logo in the corner, or the app's logo on its own. */
function Avatar({ image, logo, name }: { image?: string; logo?: string; name: string }) {
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const [failedLogo, setFailedLogo] = useState<string>();
  const icon = logo !== failedLogo ? logo : undefined;
  if (image && image !== failedPhoto) {
    return (
      <div className="relative h-12 w-12 shrink-0">
        <img src={image} onError={() => setFailedPhoto(image)} alt="" draggable={false} className="h-12 w-12 rounded-full object-cover" />
        {icon && <img src={icon} onError={() => setFailedLogo(icon)} alt="" draggable={false} className="absolute -right-1 -bottom-1 h-5 w-5 rounded-md object-contain drop-shadow" />}
      </div>
    );
  }
  if (icon) return <img src={icon} onError={() => setFailedLogo(icon)} alt="" draggable={false} className="h-12 w-12 shrink-0 rounded-[14px] object-contain" />;
  return <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-accent/15 text-[18px] font-semibold text-accent">{name.slice(0, 1).toUpperCase()}</div>;
}
