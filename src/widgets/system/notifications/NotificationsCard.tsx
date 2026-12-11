import { useEffect, useState } from "react";
import { BellOff, BellRing, CheckCheck, PanelRightOpen, Settings, ShieldCheck, X } from "lucide-react";
import { call, useService, useTopic } from "../../../core/backend";
import { useStored } from "../../../core/store";
import { relativeTime } from "../../../core/format";
import { describeError } from "../../../core/http";
import type { CardProps } from "../../../core/widget";
import { Button, CardFrame, EmptyState, ErrorState, IconButton, Section, SettingRow, Skeleton, Spinner, Toggle } from "../../../ui";
import { TOASTS_KEY } from "./toasts";
import { groupByApp, openApp, SAMPLE_LIST, type NotificationGroup, type NotificationList } from "./types";

const openWindowsPanel = () => call("system", "notifications_toggle").catch(() => {});

function AppLogo({ g }: { g: NotificationGroup }) {
  if (g.icon) return <img src={g.icon} alt="" className="h-5 w-5 shrink-0 rounded object-contain" draggable={false} />;
  return <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-track text-[10px] font-semibold text-dim">{g.appName.slice(0, 1).toUpperCase()}</span>;
}

function Group({ g, onRemove, onClear }: { g: NotificationGroup; onRemove: (id: number) => void; onClear: (g: NotificationGroup) => void }) {
  return (
    <div className="mb-2 last:mb-0">
      <div className="flex items-center gap-2 px-1 py-1">
        <AppLogo g={g} />
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-fg">{g.appName}</span>
        <span className="text-[11px] text-faint tabular-nums">{g.items.length}</span>
        <IconButton icon={X} size={14} label={`Clear ${g.appName}`} className="h-6 w-6" onClick={() => onClear(g)} />
      </div>
      <div className="flex flex-col gap-1">
        {g.items.map((n) => (
          <div
            key={n.id}
            role="button"
            tabIndex={0}
            title={`Open ${g.appName}`}
            onClick={() => void openApp(g)}
            onKeyDown={(e) => e.key === "Enter" && void openApp(g)}
            className="group relative cursor-default rounded-xl bg-tile px-3 py-2 pr-8 hover:bg-hover"
          >
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{n.title || g.appName}</span>
              <span className="shrink-0 text-[11px] text-faint">{relativeTime(n.at)}</span>
            </div>
            {n.body && <div className="mt-0.5 line-clamp-3 whitespace-pre-line text-[12px] leading-snug text-dim">{n.body}</div>}
            <button
              type="button"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(n.id);
              }}
              className="g-press absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-lg text-dim opacity-0 hover:bg-hover hover:text-fg group-hover:opacity-100"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotificationsCard({ isSample }: CardProps) {
  const live = useTopic<NotificationList>("system", "notifications", { enabled: !isSample });
  // The first read, so the card isn't empty for up to one poll interval.
  const [first, setFirst] = useState<NotificationList | undefined>(undefined);
  // The list right after a remove/clear, until the next poll catches up.
  const [local, setLocal] = useState<{ list: NotificationList; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (isSample) return;
    call<NotificationList>("system", "notifications_list")
      .then(setFirst)
      .catch((e) => setError(describeError(e)));
  }, [isSample]);

  const data = isSample ? SAMPLE_LIST : (local && Date.now() - local.at < 2500 ? local.list : undefined) ?? live ?? first;

  const apply = (p: Promise<NotificationList>) =>
    p.then((list) => setLocal({ list, at: Date.now() })).catch((e) => setError(describeError(e)));
  const remove = (id: number) => {
    if (!isSample) apply(call<NotificationList>("system", "notifications_remove", { id }));
  };
  const clearApp = (g: NotificationGroup) => {
    if (!isSample) apply(call<NotificationList>("system", "notifications_clear", { aumid: g.aumid || undefined, appName: g.appName }));
  };
  const clearAll = () => {
    if (!isSample) apply(call<NotificationList>("system", "notifications_clear", {}));
  };
  const ask = async () => {
    setAsking(true);
    try {
      setLocal({ list: await call<NotificationList>("system", "notifications_request_access"), at: Date.now() + 60_000 });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setAsking(false);
    }
  };

  let body;
  if (!data) body = error ? <ErrorState message={error} /> : <Skeleton className="h-24 w-full" />;
  else if (data.access !== "allowed") {
    body = (
      <div className="flex flex-col items-center gap-2 px-2 py-4 text-center">
        <ShieldCheck size={26} className="text-faint" />
        <div className="text-[13px] font-medium">
          {data.access === "denied" ? "SparkDock can't see notifications" : data.access === "unavailable" ? "This PC can't share notifications" : "SparkDock needs notification access"}
        </div>
        <div className="max-w-[280px] text-[12px] leading-snug text-dim">{data.message ?? "Notifications stay on this PC."}</div>
        {data.access === "unspecified" && (
          <Button variant="primary" icon={BellRing} disabled={asking} onClick={() => void ask()}>
            {asking ? <Spinner /> : "Allow access"}
          </Button>
        )}
        {data.access !== "unavailable" && (
          <Button icon={Settings} onClick={() => call("shell", "open", { target: "ms-settings:privacy-notifications" }).catch(() => {})}>
            Open notification settings
          </Button>
        )}
      </div>
    );
  } else if (data.items.length === 0) {
    body = <EmptyState icon={BellOff} title="You're all caught up" message="New notifications from your apps will show up here." />;
  } else {
    body = (
      <div className="-mx-1 max-h-[420px] overflow-y-auto pr-0.5">
        {groupByApp(data).map((g) => (
          <Group key={g.key} g={g} onRemove={remove} onClear={clearApp} />
        ))}
      </div>
    );
  }

  const count = data?.access === "allowed" ? data.items.length : 0;
  return (
    <CardFrame
      title="Notifications"
      subtitle={count > 0 ? `${count} notification${count === 1 ? "" : "s"} · click one to open the app` : "From your apps"}
      icon={BellRing}
      actions={
        <>
          {count > 0 && <IconButton icon={CheckCheck} label="Clear all" onClick={clearAll} />}
          <IconButton icon={PanelRightOpen} label="Open the Windows notification panel" onClick={openWindowsPanel} />
        </>
      }
    >
      {body}
      {error && data && <ErrorState className="mt-2" message={error} />}
      {!isSample && <ToastSettings />}
    </CardFrame>
  );
}

/** Show new notifications above the dock, and mute the Windows pop-ups (Do not disturb). */
function ToastSettings() {
  const [toasts, setToasts] = useStored<boolean>(TOASTS_KEY, true);
  const dnd = useService<boolean | null>("system", "dnd_state", undefined, { refreshMs: 6000 });
  const setDnd = (on: boolean) =>
    call("system", "toggle_set", { id: "dnd", on })
      .then(() => dnd.refresh())
      .catch(() => call("shell", "open", { target: "ms-settings:notifications" }).catch(() => {}));
  return (
    <Section title="Pop-ups" className="mt-3 mb-0">
      <SettingRow label="Show above the dock" description="New notifications pop up as a card over the dock, with Open and Clear.">
        <Toggle checked={toasts} onChange={setToasts} label="Show above the dock" />
      </SettingRow>
      <SettingRow label="Hide Windows pop-ups" description="Turns on Do not disturb. Notifications still arrive here; only Windows' own pop-up is muted.">
        <Toggle checked={dnd.data === true} disabled={dnd.data === null} onChange={(v) => void setDnd(v)} label="Hide Windows pop-ups" />
      </SettingRow>
    </Section>
  );
}
