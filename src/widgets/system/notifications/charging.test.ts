import { afterEach, expect, it, vi } from "vitest";
import { dismissKey, notify } from "../../../automations/alerts";
import { mockEmit } from "../../../core/mock";
import { listenCharging } from "./charging";

vi.mock("../../../automations/alerts", () => ({ notify: vi.fn(), dismissKey: vi.fn() }));

function sample(charging: boolean, percent: number | null, pluggedIn = charging, present = true, at = Date.now()) {
  mockEmit("system", "battery", { charging, percent, pluggedIn, present, at });
}

afterEach(() => vi.clearAllMocks());

it("ignores cached data, startup, missing batteries and a charger with charging paused", () => {
  const stop = listenCharging();
  try {
    sample(false, 50, false, true, 1);
    sample(true, 51);
    sample(false, null, true, false);
    sample(true, 55);
    sample(false, 100, true);
    expect(notify).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it("announces charging once, dismisses on unplug and omits unavailable percentages", () => {
  const stop = listenCharging();
  try {
    sample(false, 42);
    sample(false, 42, true);
    sample(true, 42);
    sample(true, 43);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "Charging", body: "42%", compact: "good" }));
    sample(false, 43);
    expect(dismissKey).toHaveBeenCalledWith("system:charging");
    sample(true, null);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ body: undefined }));
  } finally {
    stop();
  }
  sample(false, 45);
  sample(true, 45);
  expect(notify).toHaveBeenCalledTimes(2);
});
