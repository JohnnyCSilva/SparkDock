import { Download, LogOut, Lock, Moon, Power, RotateCcw, SlidersHorizontal, Snowflake, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { call, useService } from "../../../core/backend";
import { describeError } from "../../../core/http";
import type { CardProps } from "../../../core/widget";
import { cx } from "../../../ui";
import { openCustomize, type PowerStatus } from "./shared";

type Action = "lock" | "sleep" | "hibernate" | "signout" | "restart" | "shutdown";

interface Item {
  id: string;
  action: Action;
  update?: boolean;
  label: string;
  icon: LucideIcon;
  /** Ask for a second click first. */
  confirm?: boolean;
}

function items(s: PowerStatus | undefined): Item[][] {
  const pending = Boolean(s?.updatesPending);
  return [
    [
      { id: "lock", action: "lock", label: "Lock", icon: Lock },
      ...(s?.canSleep !== false ? [{ id: "sleep", action: "sleep" as const, label: "Sleep", icon: Moon }] : []),
      ...(s?.canHibernate ? [{ id: "hibernate", action: "hibernate" as const, label: "Hibernate", icon: Snowflake }] : []),
      { id: "signout", action: "signout", label: "Sign out", icon: LogOut, confirm: true },
    ],
    [
      ...(pending
        ? [
            { id: "update-restart", action: "restart" as const, update: true, label: "Update and restart", icon: RotateCcw, confirm: true },
            { id: "update-shutdown", action: "shutdown" as const, update: true, label: "Update and shut down", icon: Power, confirm: true },
          ]
        : []),
      { id: "restart", action: "restart", label: "Restart", icon: RotateCcw, confirm: true },
      { id: "shutdown", action: "shutdown", label: "Shut down", icon: Power, confirm: true },
    ],
  ];
}

/** The Power button's menu: lock, sleep, sign out, restart, shut down; "Update and ..." when updates wait. */
export function PowerMenu({ close, isSample, customizable = true }: Pick<CardProps, "close" | "isSample"> & { customizable?: boolean }) {
  const status = useService<PowerStatus>("system", "power_status", undefined, { enabled: !isSample });
  const [armed, setArmed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  const run = (it: Item) => {
    if (isSample) return;
    if (it.confirm && armed !== it.id) {
      setArmed(it.id);
      return;
    }
    setArmed(null);
    // Lock and sleep return only once the PC is back: close first. The rest close once Windows took it.
    const quick = it.action === "lock" || it.action === "sleep" || it.action === "hibernate";
    if (quick) close();
    call("system", "power_action", { action: it.action, update: Boolean(it.update) })
      .then(() => {
        if (!quick) close();
      })
      .catch((e) => setError(describeError(e)));
  };

  return (
    <div className="p-1.5 text-[13px]" role="menu">
      {status.data?.updatesPending && (
        <button
          type="button"
          className="mb-1 flex w-full items-center gap-2.5 rounded-lg bg-warn/12 px-2.5 py-2 text-left text-warn hover:bg-warn/20"
          onClick={() => {
            close();
            void call("shell", "open", { target: "ms-settings:windowsupdate" }).catch(() => {});
          }}
        >
          <Download size={15} className="shrink-0" />
          <span className="leading-tight">Updates are ready to install</span>
        </button>
      )}
      {items(status.data).map((group, gi) => (
        <div key={gi} className={cx(gi > 0 && "mt-1 border-t border-line pt-1")}>
          {group.map((it) => {
            const sure = armed === it.id;
            return (
              <button
                key={it.id}
                type="button"
                role="menuitem"
                disabled={isSample}
                className={cx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left hover:bg-hover", sure && "bg-bad/15 text-bad hover:bg-bad/20")}
                onClick={() => run(it)}
              >
                <it.icon size={15} className={cx("shrink-0", sure ? "text-bad" : "text-dim")} />
                <span className="min-w-0 flex-1 truncate">{sure ? "Click again to confirm" : it.label}</span>
              </button>
            );
          })}
        </div>
      ))}
      {customizable && <div className="mt-1 border-t border-line pt-1">
        <button type="button" role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-dim hover:bg-hover hover:text-fg" onClick={openCustomize}>
          <SlidersHorizontal size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Customize buttons…</span>
        </button>
      </div>}
      {error && <div className="px-2.5 pt-1 pb-0.5 text-[11.5px] text-bad">{error}</div>}
    </div>
  );
}
