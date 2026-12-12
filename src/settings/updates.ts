/**
 * App updates (Rust: services/core/update.rs). Rust checks GitHub at start and every few hours,
 * downloads a new version in the background and keeps it pending; the page shows one alert when
 * it is ready and the Restart and update button in Settings > About.
 */
import { useEffect, useState } from "react";
import { call, on } from "../core/backend";
import { isMainWindow } from "../core/windowLabel";
import { notify } from "../automations";

export type UpdateState = "idle" | "checking" | "downloading" | "ready" | "installing" | "error" | "off" | "unavailable";

export interface UpdateStatus {
  current: string;
  state: UpdateState;
  /** The new version (checking found one, downloading or ready). */
  version?: string | null;
  notes?: string | null;
  /** 0..1 while downloading. */
  progress?: number | null;
  error?: string | null;
  /** Last check, ms since 1970. */
  checkedAt?: number | null;
}

/** Store key read by Rust: check and download by themselves (default on). */
export const AUTO_UPDATE_KEY = "app.autoUpdate";

export const installUpdate = () => call("app", "update_install").catch(() => {});
export const checkForUpdate = () => call<UpdateStatus>("app", "update_check");

export function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    let alive = true;
    call<UpdateStatus>("app", "update_status")
      .then((s) => alive && s && setStatus(s))
      .catch(() => {});
    const off = on<UpdateStatus>("app", "update", (s) => s && setStatus(s));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return status;
}

let started = false;

/** One alert per version once it is downloaded (main window only). */
export function startUpdateAlerts(): void {
  if (started || !isMainWindow) return;
  started = true;
  let announced = "";
  const announce = (s: UpdateStatus | null) => {
    if (!s || s.state !== "ready" || !s.version || s.version === announced) return;
    announced = s.version;
    notify({
      kind: "automation",
      title: `SparkDock ${s.version} is ready`,
      body: "Restart SparkDock to update. It takes a few seconds.",
      key: "app.update",
      sticky: true,
      silent: true,
      actions: [
        { label: "Restart and update", primary: true, run: () => void installUpdate() },
        { label: "Later", run: () => {} },
      ],
    });
  };
  call<UpdateStatus>("app", "update_status").then(announce).catch(() => {});
  on<UpdateStatus>("app", "update", announce);
}
