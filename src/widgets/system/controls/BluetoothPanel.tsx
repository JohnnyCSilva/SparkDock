import { BatteryMedium, Bluetooth, BluetoothOff, Gamepad2, Headphones, Laptop, Mouse, Plus, Settings2, Smartphone } from "lucide-react";
import { call, useService } from "../../../core/backend";
import { describeError } from "../../../core/http";
import { useInterval } from "../../../core/useVisible";
import type { CardProps } from "../../../core/widget";
import { Button, CardFrame, EmptyState, ErrorState, Skeleton, Toggle, cx } from "../../../ui";
import { useToggles } from "../quick-toggles/useToggles";
import type { BtDevice } from "../shared/types";

function deviceIcon(kind: BtDevice["kind"]) {
  if (kind === "audio") return Headphones;
  if (kind === "input") return Mouse;
  if (kind === "phone") return Smartphone;
  if (kind === "computer") return Laptop;
  return Gamepad2;
}

const open = (target: string) => void call("shell", "open", { target }).catch(() => {});

/** Bluetooth on/off and the paired devices (battery where Windows knows it). */
export function BluetoothPanel({ isSample }: CardProps) {
  const toggles = useToggles(!isSample);
  const known = toggles.state?.bluetooth;
  const on = toggles.override.bluetooth ?? Boolean(known);
  const enabled = !isSample && on;
  const devices = useService<BtDevice[]>("system", "bluetooth_devices", undefined, { enabled });
  // The worker timeout exceeds the refresh period. Never supersede a pending reply.
  useInterval(devices.refresh, enabled && !devices.loading ? 10_000 : null);
  const list = [...(devices.data ?? [])].sort((a, b) => Number(b.connected) - Number(a.connected));

  return (
    <CardFrame
      title="Bluetooth"
      subtitle={known == null ? (toggles.state ? "Not on this PC" : "…") : on ? `${list.filter((d) => d.connected).length} connected` : "Off"}
      icon={on ? Bluetooth : BluetoothOff}
      actions={known != null ? <Toggle checked={on} onChange={() => void toggles.flip("bluetooth")} label="Bluetooth" /> : undefined}
      footer={
        <>
          <Button size="sm" icon={Plus} onClick={() => open("ms-settings:bluetooth")}>
            Add device
          </Button>
          <Button size="sm" variant="ghost" icon={Settings2} onClick={() => open("ms-settings:bluetooth")}>
            Settings
          </Button>
        </>
      }
    >
      {toggles.state && known == null && <EmptyState icon={BluetoothOff} title="No Bluetooth here" message="This PC has no Bluetooth radio." />}
      {known != null && !on && <EmptyState icon={BluetoothOff} title="Bluetooth is off" message="Turn it on to use your headphones, mouse and other devices." />}
      {toggles.error && <ErrorState className="mt-2" message={describeError(toggles.error)} onRetry={toggles.refresh} />}
      {((!toggles.state && toggles.loading && !toggles.error) || (on && !devices.data && !devices.error)) && (
        <div className="flex flex-col gap-2 py-1">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      )}
      {on && devices.data && !devices.error && list.length === 0 && <EmptyState icon={Bluetooth} title="No devices yet" message="Pair one with Add device." />}
      {on && list.length > 0 && (
        <div className="-mx-2 flex max-h-[320px] flex-col overflow-y-auto">
          {list.map((d) => {
            const Icon = deviceIcon(d.kind);
            return (
              <button
                key={d.id}
                type="button"
                className={cx("flex items-center gap-2.5 rounded-lg px-2 py-2 text-left", d.connected ? "bg-accent/10" : "hover:bg-hover")}
                onClick={() => open("ms-settings:bluetooth")}
              >
                <Icon size={16} className={cx("shrink-0", d.connected ? "text-accent" : "text-dim")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-fg" translate="no">
                    {d.name}
                  </span>
                  <span className="block truncate text-[11px] text-dim">{d.connected ? "Connected" : "Paired"}</span>
                </span>
                {d.battery !== null && (
                  <span className={cx("flex shrink-0 items-center gap-1 text-[12px] tabular-nums", d.battery <= 20 ? "text-bad" : "text-dim")}>
                    <BatteryMedium size={14} /> {d.battery}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {on && devices.error && <ErrorState className="mt-2" message={describeError(devices.error)} onRetry={devices.refresh} />}
    </CardFrame>
  );
}
