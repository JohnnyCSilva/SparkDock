import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mockService, setMockLatency } from "../../../core/mock";
import { BluetoothPanel } from "./BluetoothPanel";

beforeEach(() => {
  vi.useFakeTimers();
  setMockLatency(0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setMockLatency(40);
});

async function openPanel() {
  await act(async () => {
    render(<BluetoothPanel instanceId="controls" config={{}} setConfig={() => {}} close={() => {}} isSample={false} />);
  });
}

it("waits for slow radio and device replies, then refreshes while open", async () => {
  const devices = vi.fn().mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    return [
      { id: "1", name: "Mouse", connected: false, kind: "input", battery: null },
      { id: "2", name: "Headphones", connected: true, kind: "audio", battery: 62 },
    ];
  }).mockResolvedValue([]);
  mockService("system", {
    toggles_state: async () => {
      await new Promise((resolve) => setTimeout(resolve, 6000));
      return { bluetooth: true };
    },
    bluetooth_devices: devices,
  });
  await openPanel();
  expect(devices).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(6000));
  expect(devices).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(12_000));
  expect(screen.getAllByText(/^(Mouse|Headphones)$/).map((el) => el.textContent)).toEqual(["Headphones", "Mouse"]);
  expect(screen.getByText("62%")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText("No devices yet")).toBeTruthy();
});

it("offers Retry for radio and device errors and stops polling when off", async () => {
  const radio = vi.fn().mockRejectedValueOnce("timeout: radio").mockResolvedValue({ bluetooth: true });
  const devices = vi.fn().mockRejectedValueOnce("timeout: devices").mockResolvedValue([]);
  mockService("system", { toggles_state: radio, bluetooth_devices: devices });
  await openPanel();
  for (let i = 0; i < 2; i++) {
    await act(async () => { fireEvent.click(screen.getByText("Retry")); });
  }
  expect(screen.getByText("No devices yet")).toBeTruthy();
  radio.mockResolvedValue({ bluetooth: false });
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText("Bluetooth is off")).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(devices).toHaveBeenCalledTimes(2);
});
