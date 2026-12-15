import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { loadMocks, setMockLatency } from "../core/mock";
import { getWidget, loadAllWidgets, widgetIds } from "../core/registry";
import { TileHost } from "./TileHost";
import { controlsWidth } from "../widgets/system/controls";
import { CardHost } from "./CardHost";
import { ContextMenu } from "./ContextMenu";
import { DEFAULT_DOCK, migrateDock, useDock } from "./layout";
import { ui, useDockUi } from "./ui";

beforeAll(async () => {
  setMockLatency(0);
  await loadMocks();
  await loadAllWidgets();
});

afterEach(() => {
  cleanup();
  ui.closeAll();
  useDock.setState(DEFAULT_DOCK, true);
});

function menu(widgetId: string) {
  useDock.setState({ instances: [{ instanceId: "test", widgetId, config: {} }] });
  ui.openMenu(100, "test");
  render(<><ContextMenu /><CardHost /></>);
}

const config = () => useDock.getState().instances[0].config;

it("migrates only retired entries and preserves identity, order and custom settings", () => {
  const ids = ["weather.now", "media.compact", "system.quick-toggles", "stocks.chart", "media.bar",
    "online.gmail", "productivity.whatsapp", "system.temperature", "clocks.world", "media.mini", "clocks.clock"];
  const saved = { spacing: 9, instances: ids.map((widgetId, i) => ({
    widgetId, instanceId: String(i), config: { albumAccent: true, toggles: ["dnd"] },
  })) };
  const migrated = migrateDock(saved);
  expect(migrated.instances?.map(i => i.instanceId)).toEqual(["1", "2", "4", "9", "10"]);
  expect(migrated.instances?.map(i => i.config.format)).toEqual(["compact", undefined, "bar", "mini", undefined]);
  expect(migrated.instances?.[1]).toEqual({ ...saved.instances[2], widgetId: "system.command-center" });
  expect(migrated.instances?.[0].config.albumAccent).toBe(true);
  expect(migrated.spacing).toBe(9);
  expect(migrateDock(migrated)).toEqual(migrated);
  expect(ids.slice(0, -1).some(id => widgetIds.includes(id))).toBe(false);
  expect(DEFAULT_DOCK.instances.every(i => widgetIds.includes(i.widgetId))).toBe(true);
});

it.each(["clocks.clock", "clocks.dayclock"])("edits %s width immediately, including 100 and 125 pixels", async widgetId => {
  menu(widgetId);
  fireEvent.click(screen.getByText("Edit widget"));
  const slider = await screen.findByRole("slider", { name: "Width" });
  for (const width of [100, 125]) {
    fireEvent.change(slider, { target: { value: width } });
    expect(getWidget(widgetId)?.width?.(config(), 44, 6)).toBe(width);
    expect(screen.getByText(width + " px")).toBeTruthy();
  }
});

it("switches the same player between all four formats", async () => {
  menu("media.nowplaying");
  fireEvent.click(screen.getByText("Edit widget"));
  await screen.findByRole("radio", { name: "Compact" });
  for (const name of ["Compact", "Mini", "Bar", "Normal"]) {
    fireEvent.click(screen.getByRole("radio", { name }));
    expect(config().format).toBe(name.toLowerCase());
    expect(useDock.getState().instances[0].widgetId).toBe("media.nowplaying");
  }
});

it("edits controls in the menu and reorders them by pointer", () => {
  menu("system.controls");
  fireEvent.click(screen.getByText("Circle"));
  fireEvent.click(screen.getByText("Dot"));
  expect(config()).toMatchObject({ shape: "circle", indicator: "dot" });
  const first = screen.getAllByTitle("Drag to reorder")[0];
  const list = first.closest("[data-control]")!.parentElement!;
  const target = list.querySelector('[data-control="notifications"]');
  list.setPointerCapture = vi.fn();
  const original = document.elementFromPoint;
  document.elementFromPoint = () => target;
  try {
    fireEvent.pointerDown(first, { pointerId: 1, button: 0 });
    fireEvent.pointerMove(list, { pointerId: 1, clientX: 12, clientY: 45 });
    fireEvent.lostPointerCapture(list);
    expect(config().buttons).toEqual(["tray", "notifications", "volume", "power"]);
  } finally {
    document.elementFromPoint = original;
  }
  fireEvent.click(screen.getByLabelText("Remove Power from the tile"));
  fireEvent.click(screen.getByLabelText("Put Battery on the tile"));
  expect(config().buttons).toEqual(["tray", "notifications", "volume", "battery"]);
  expect(controlsWidth(1, 44)).toBe(44);
  expect(controlsWidth(4, 44)).toBe(44 + 3 * (34 + 4));
});

it("opens Command Center and returns from power without running an action", async () => {
  useDock.setState({ instances: [{ instanceId: "center", widgetId: "system.command-center", config: {} }] });
  ui.openCard("center", { left: 80, width: 44 });
  render(<CardHost />);
  await screen.findByText("Wi-Fi");
  for (const label of ["Wi-Fi", "Bluetooth", "Volume", "Brightness", "Battery"]) {
    expect(screen.getByText(label)).toBeTruthy();
  }
  fireEvent.click(screen.getByLabelText("Power"));
  expect(screen.getByText("Restart")).toBeTruthy();
  expect(screen.queryByText("Customize buttons…")).toBeNull();
  fireEvent.click(screen.getByText("Command Center"));
  expect(screen.getByText("Wi-Fi")).toBeTruthy();
});

it("offers an editor even for a single-action tile", () => {
  menu("system.show-desktop");
  fireEvent.click(screen.getByText("Edit widget"));
  expect(useDockUi.getState().card?.editing).toBe(true);
  fireEvent.click(screen.getByLabelText("Names on hover"));
  expect(config().hoverName).toBe(false);
});

it("keeps the format picker out of the regular music card", async () => {
  useDock.setState({ instances: [{ instanceId: "music", widgetId: "media.nowplaying", config: { format: "bar" } }] });
  ui.openCard("music", { left: 80, width: 140 });
  render(<CardHost />);
  await screen.findByText("Now Playing");
  expect(screen.queryByText("Format")).toBeNull();
  expect(screen.queryByRole("radiogroup")).toBeNull();
});

it("adds the embedded center without replacing Controls and keeps preferences separate", async () => {
  menu("system.controls");
  fireEvent.click(screen.getByLabelText("Put Command Center on the tile"));
  const buttons = ["volume", "tray", "notifications", "power", "commandCenter"];
  expect(config().buttons).toEqual(buttons);
  const def = getWidget("system.controls")!;
  render(<TileHost def={def} instanceId="test" config={config()} height={44}
    isSample={false} visible openCard={() => {}} setConfig={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Command Center" }));
  await screen.findByText("Wi-Fi");
  expect(screen.getByText("Bluetooth")).toBeTruthy();
  expect(screen.getByText("Brightness")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Quick controls"));
  fireEvent.click(screen.getByLabelText("Keep awake"));
  expect(config()).toMatchObject({ buttons, center: { toggles: ["dnd"] } });
  expect(getWidget("system.command-center")?.defaultConfig?.toggles).toEqual(["dnd", "keepAwake"]);
});

it("keeps full accessible names on both compact sound buttons", async () => {
  useDock.setState({ instances: [{ instanceId: "sound", widgetId: "media.output", config: {} }] });
  ui.openCard("sound", { left: 80, width: 90 });
  render(<CardHost />);
  const mixer = await screen.findByRole("button", { name: "Volume mixer" });
  const settings = screen.getByRole("button", { name: "Sound settings" });
  expect(mixer.textContent).toBe("Mixer");
  expect(settings.textContent).toBe("Settings");
  expect(mixer.parentElement).toBe(settings.parentElement);
});
