import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dayClock from "../widgets/clocks/dayclock";
import { useService } from "./backend";
import { mockService, setMockLatency } from "./mock";
import { useNow, VisibleProvider } from "./useVisible";

beforeEach(() => {
  vi.useFakeTimers();
  setMockLatency(0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setMockLatency(40);
});

it("shares ticks across visible clocks and stops on hide, pause or unmount", () => {
  function Clock({ paused }: { paused: boolean }) {
    return <span>{useNow(paused ? null : "second").getTime()}</span>;
  }
  const row = (visible: boolean, paused = false) => (
    <VisibleProvider value={visible}>
      <Clock paused={paused} /><Clock paused={paused} /><Clock paused={paused} />
    </VisibleProvider>
  );
  const baseline = vi.getTimerCount();
  const view = render(row(true));
  expect(vi.getTimerCount()).toBe(baseline + 1);
  act(() => vi.advanceTimersByTime(1100));
  const before = view.container.textContent;
  view.rerender(row(false));
  expect(vi.getTimerCount()).toBe(baseline);
  act(() => vi.advanceTimersByTime(5000));
  expect(view.container.textContent).toBe(before);
  view.rerender(row(true));
  expect(view.container.textContent).not.toBe(before);
  view.rerender(row(true, true));
  expect(vi.getTimerCount()).toBe(baseline);
  view.rerender(row(true));
  view.unmount();
  expect(vi.getTimerCount()).toBe(baseline);
});

it("skips overlapping polls and immediately switches to a new target", async () => {
  const read = vi.fn(async ({ id }: { id: number }) => {
    await new Promise(resolve => setTimeout(resolve, id === 1 ? 2500 : 50));
    return id;
  });
  mockService("test", { read });
  const { result, rerender } = renderHook(
    (id: number) => useService<number>("test", "read", { id }, { refreshMs: 1000 }),
    { initialProps: 1 },
  );
  await act(() => vi.advanceTimersByTimeAsync(2100));
  expect(read).toHaveBeenCalledTimes(1);
  rerender(2);
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(result.current.data).toBe(2);
  expect(read).toHaveBeenCalledTimes(2);
  rerender(3);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(result.current.data).toBe(3);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(read).toHaveBeenCalledTimes(4);
});

it("keeps unchanged quiet polls out of React and publishes changes", async () => {
  let on = false;
  let renders = 0;
  mockService("test", { status: async () => ({ on }) });
  const { result } = renderHook(() => {
    renders++;
    return useService<{ on: boolean }>("test", "status", undefined, { refreshMs: 1000, quietPoll: true });
  });
  await act(() => vi.advanceTimersByTimeAsync(100));
  const baseline = renders;
  await act(() => vi.advanceTimersByTimeAsync(12000));
  expect(renders).toBe(baseline);
  on = true;
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(result.current.data?.on).toBe(true);
  expect(renders).toBe(baseline + 1);
});

it("ticks the seconds ring without reformatting the date or resizing the time", () => {
  vi.setSystemTime(new Date(2026, 11, 15, 17, 15, 10));
  const format = vi.spyOn(Date.prototype, "toLocaleDateString");
  const Tile = dayClock.Tile;
  const props = { instanceId: "day", size: 44, isSample: false, openCard: vi.fn(), setConfig: vi.fn() };
  const config = { ...dayClock.defaultConfig!, showDay: true, width: 125 };
  try {
    const view = render(<Tile {...props} config={config} />);
    const initial = format.mock.calls.length;
    expect(initial).toBeGreaterThan(0);
    expect(view.container.firstElementChild?.getAttribute("style")).toContain("125px");
    act(() => vi.advanceTimersByTime(5100));
    expect(format).toHaveBeenCalledTimes(initial);
    view.rerender(<Tile {...props} config={{ ...config, width: 100, secondsRing: false }} />);
    expect(view.container.firstElementChild?.getAttribute("style")).toContain("100px");
    expect(view.container.querySelector("svg")).toBeNull();
    expect(vi.getTimerCount()).toBe(1);
  } finally {
    format.mockRestore();
  }
});
