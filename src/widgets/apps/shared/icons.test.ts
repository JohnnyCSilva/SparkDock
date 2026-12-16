import { expect, it, vi } from "vitest";
import { mockService, setMockLatency } from "../../../core/mock";
import { loadIcon } from "./icons";

it("coalesces requests, retains frequently used icons and evicts old payloads", async () => {
  setMockLatency(0);
  const icon = vi.fn(({ source }: { source: string }) => source.repeat(1024 * 1024));
  mockService("apps", { icon });
  const a = loadIcon("A", 32);
  expect(loadIcon("A", 32)).toBe(a);
  await a;
  for (const key of ["B", "C", "D", "A", "E", "A"]) await loadIcon(key, 32);
  expect(icon).toHaveBeenCalledTimes(5);
  await loadIcon("B", 32);
  expect(icon).toHaveBeenCalledTimes(6);
});
