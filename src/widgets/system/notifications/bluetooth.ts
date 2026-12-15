import { BluetoothConnected } from "lucide-react";
import { notify } from "../../../automations/alerts";
import { on } from "../../../core/backend";

interface Connections {
  generation: number;
  devices: Record<string, string>;
}

export function listenBluetooth() {
  let previous: Connections | undefined;
  return on<Connections>("system", "bluetooth_connections", (current) => {
    const last = previous;
    previous = current;
    // A subscription can replay an older snapshot before the new watchers are ready.
    if (!last || last.generation !== current.generation) return;
    for (const [id, name] of Object.entries(current.devices)) {
      if (Object.hasOwn(last.devices, id)) continue;
      notify({
        kind: "automation",
        key: `bluetooth:${id}`,
        icon: BluetoothConnected,
        compact: "accent",
        title: "Connected",
        body: name,
        silent: true,
      });
    }
  });
}
