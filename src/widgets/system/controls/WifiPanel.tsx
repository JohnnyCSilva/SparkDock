import { Lock, MapPin, Settings2, Wifi, WifiHigh, WifiLow, WifiOff, WifiZero, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { call, useService } from "../../../core/backend";
import { describeError } from "../../../core/http";
import type { CardProps } from "../../../core/widget";
import { Button, CardFrame, EmptyState, ErrorState, Skeleton, Spinner, Toggle, cx } from "../../../ui";
import { useToggles } from "../quick-toggles/useToggles";
import type { WifiList, WifiNetwork } from "./shared";

function signalIcon(signal: number): LucideIcon {
  if (signal >= 75) return Wifi;
  if (signal >= 50) return WifiHigh;
  if (signal >= 25) return WifiLow;
  return WifiZero;
}

const open = (target: string) => void call("shell", "open", { target }).catch(() => {});

/** Wi-Fi on/off and the networks in range: a saved one connects in a click; a new one opens Windows' list for its password. */
export function WifiPanel({ isSample }: CardProps) {
  const toggles = useToggles(!isSample);
  const wifi = toggles.state?.wifi ?? null;
  const on = toggles.override.wifi ?? Boolean(wifi?.on);
  const list = useService<WifiList>("system", "wifi_networks", undefined, { refreshMs: 4000, enabled: !isSample && on });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (n: WifiNetwork) => {
    setError(null);
    if (n.connected) return;
    if (!n.known) {
      // A new network needs its password: Windows' own list asks for it.
      open("ms-availablenetworks:");
      return;
    }
    setBusy(n.ssid);
    try {
      await call("system", "wifi_connect", { ssid: n.ssid });
      setTimeout(() => {
        list.refresh();
        toggles.refresh();
      }, 1500);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setTimeout(() => setBusy(null), 1500);
    }
  };

  const disconnect = async () => {
    setError(null);
    try {
      await call("system", "wifi_disconnect");
      setTimeout(() => {
        list.refresh();
        toggles.refresh();
      }, 800);
    } catch (e) {
      setError(describeError(e));
    }
  };

  const data = list.data;
  return (
    <CardFrame
      title="Wi-Fi"
      subtitle={!wifi ? (toggles.state ? "Not on this PC" : "…") : !on ? "Off" : wifi.connected ? (wifi.ssid ?? "Connected") : "Not connected"}
      icon={on ? Wifi : WifiOff}
      actions={wifi ? <Toggle checked={on} onChange={() => void toggles.flip("wifi")} label="Wi-Fi" /> : undefined}
      footer={
        <>
          <Button size="sm" icon={Settings2} onClick={() => open("ms-settings:network-wifi")}>
            Wi-Fi settings
          </Button>
          <Button size="sm" variant="ghost" onClick={() => open("ms-availablenetworks:")}>
            More networks
          </Button>
        </>
      }
    >
      {toggles.state && !wifi && <EmptyState icon={WifiOff} title="No Wi-Fi here" message="This PC has no Wi-Fi adapter." />}
      {wifi && !on && <EmptyState icon={WifiOff} title="Wi-Fi is off" message="Turn it on to see the networks around you." />}
      {wifi && on && data?.denied && (
        <EmptyState
          icon={MapPin}
          title="Network names are hidden"
          message="Windows shows Wi-Fi names to apps only with location access on."
          action={
            <Button size="sm" icon={MapPin} onClick={() => open("ms-settings:privacy-location")}>
              Location settings
            </Button>
          }
        />
      )}
      {wifi && on && !data && !list.error && (
        <div className="flex flex-col gap-2 py-1">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      )}
      {wifi && on && data && !data.denied && (
        <div className="-mx-2 flex max-h-[320px] flex-col overflow-y-auto">
          {data.networks.length === 0 && <div className="px-2 py-3 text-[12px] text-dim">Looking for networks…</div>}
          {data.networks.map((n) => {
            const Icon = signalIcon(n.signal);
            return (
              <div key={n.ssid} className={cx("group flex items-center gap-2.5 rounded-lg px-2 py-2", n.connected ? "bg-accent/10" : "hover:bg-hover")}>
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => void pick(n)} title={n.ssid}>
                  <Icon size={16} className={cx("shrink-0", n.connected ? "text-accent" : "text-dim")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-fg" translate="no">{n.ssid}</span>
                    <span className="block truncate text-[11px] text-dim">
                      {n.connected ? "Connected" : n.known ? "Saved" : n.secured ? "Secured" : "No password"}
                    </span>
                  </span>
                  {n.secured && !n.connected && <Lock size={12} className="shrink-0 text-faint" />}
                  {busy === n.ssid && <Spinner size={14} />}
                </button>
                {n.connected && (
                  <Button size="sm" variant="ghost" onClick={() => void disconnect()}>
                    Disconnect
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {(error || (list.error && !data)) && <ErrorState className="mt-2" message={error ?? describeError(list.error)} onRetry={list.refresh} />}
    </CardFrame>
  );
}
