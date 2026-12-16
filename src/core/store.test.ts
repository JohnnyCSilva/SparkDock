import { expect, it, vi } from "vitest";
import { loadMocks, mockEmit, setMockLatency } from "./mock";
import { getStored, loadStore, setStored } from "./store";

it("keeps a slider edit over an earlier echo and accepts later changes from another window", async () => {
  await loadMocks();
  setMockLatency(0);
  await loadStore();
  vi.useFakeTimers();
  try {
    const key = "settings.radius";
    setStored(key, 32);
    mockEmit("store", "changed", { key, value: 0 });
    expect(getStored(key, 16)).toBe(32);
    await vi.advanceTimersByTimeAsync(200);
    mockEmit("store", "changed", { key, value: 8 });
    expect(getStored(key, 16)).toBe(8);
  } finally {
    vi.useRealTimers();
  }
});
