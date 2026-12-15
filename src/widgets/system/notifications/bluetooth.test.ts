import { expect, it, vi } from "vitest";
import { notify } from "../../../automations/alerts";
import { mockEmit } from "../../../core/mock";
import { listenBluetooth } from "./bluetooth";

vi.mock("../../../automations/alerts", () => ({ notify: vi.fn() }));

it("only announces new connections, including reconnects, once per device", () => {
  const stop = listenBluetooth();
  const snapshot = (devices: Record<string, string>, generation = 1) =>
    mockEmit("system", "bluetooth_connections", { devices, generation });
  try {
    snapshot({ mouse: "Mouse" });
    expect(notify).not.toHaveBeenCalled();
    snapshot({ mouse: "Mouse", audio: "Headphones" });
    snapshot({ mouse: "Mouse", audio: "Headphones" });
    snapshot({ mouse: "Mouse" });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "New Bluetooth device connected", body: "Headphones" }));
    snapshot({ mouse: "Mouse", audio: "Headphones" });
    expect(notify).toHaveBeenCalledTimes(2);
    snapshot({ keyboard: "Keyboard" }, 2);
    expect(notify).toHaveBeenCalledTimes(2);
  } finally {
    stop();
  }
  snapshot({ phone: "Phone" }, 2);
  expect(notify).toHaveBeenCalledTimes(2);
});
