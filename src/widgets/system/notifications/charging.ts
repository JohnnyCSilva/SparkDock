import { BatteryCharging } from "lucide-react";
import { dismissKey, notify } from "../../../alerts/alerts";
import { on } from "../../../core/backend";
import type { BatteryState } from "../shared/types";

const KEY = "system:charging";

export function listenCharging() {
  const startedAt = Date.now();
  let charging: boolean | undefined;
  return on<BatteryState>("system", "battery", (battery) => {
    // Ignore cached samples from a previous subscription.
    if (battery.at < startedAt) return;
    const previous = charging;
    charging = battery.present ? battery.pluggedIn && battery.charging : undefined;
    if (previous && !charging) dismissKey(KEY);
    if (previous !== false || !charging) return;
    notify({
      kind: "system",
      key: KEY,
      compact: "good",
      icon: BatteryCharging,
      title: "Charging",
      body: battery.percent == null ? undefined : `${battery.percent}%`,
      silent: true,
    });
  });
}
