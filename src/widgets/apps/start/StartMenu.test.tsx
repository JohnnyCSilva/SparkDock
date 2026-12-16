import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";
import { radiusScale } from "../../../appearance/radius";
import { loadMocks, mockEmit, mockService, setMockLatency } from "../../../core/mock";
import { getStored, setStored } from "../../../core/store";
import { useDock } from "../../../dock/layout";
import { layouts, toggleStart, useStart, useStartKey } from "../../../dock/start";
import { ui, useDockUi } from "../../../dock/ui";
import { place, resolvePins, savePins } from "./pins";
import { SAMPLE_APPS } from "../shared/sample";
import { fold } from "./model";
import StartMenu from "./StartMenu";

beforeAll(async () => {
  setMockLatency(0);
  await loadMocks();
});

afterEach(() => {
  cleanup();
  ui.closeAll();
  setStored("apps.startPins", []);
  setStored("settings.radius", 16);
  useStart.setState(useStart.getInitialState(), true);
});

it("keeps Windows as default and toggles only the custom panel when enabled", () => {
  expect(useStart.getState().enabled).toBe(false);
  expect(useStart.getState().winKey).toBe(false);
  expect(useStart.getState().layout).toBe("Dock");
  useStart.setState({ enabled: true });
  toggleStart();
  expect(useDockUi.getState().panel).toBe("start");
  toggleStart();
  expect(useDockUi.getState().panel).toBeNull();
});

it("closes Start on the second consecutive Windows key event, even before the menu mounts", () => {
  useStart.setState({ enabled: true, winKey: true });
  renderHook(useStartKey);
  act(() => {
    mockEmit("shell", "start", "main");
    expect(useDockUi.getState().panel).toBe("start");
    mockEmit("shell", "start", "main");
    expect(useDockUi.getState().panel).toBeNull();
  });
});

it.each(layouts)("searches and manages independent pins in %s", async layout => {
  const dock = useDock.getState().instances;
  useStart.setState({ layout });
  render(<StartMenu />);
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "  cHrÓ   goO " } });
  const result = await screen.findByText("Google Chrome");
  expect(screen.queryByText("Spotify")).toBeNull();
  fireEvent.contextMenu(result);
  fireEvent.click(screen.getByText("Pin to Start"));
  expect(getStored("apps.startPins", [])).toEqual(["aumid:chrome"]);
  fireEvent.contextMenu(screen.getAllByText("Google Chrome")[0]);
  fireEvent.click(screen.getByText("Unpin from Start"));
  expect(getStored("apps.startPins", [])).toEqual([]);
  expect(useDock.getState().instances).toBe(dock);
});

it("reorders in either direction and accepts new pins without duplicates", () => {
  const [a,b,c,d] = SAMPLE_APPS;
  const pins = [a,b,c];
  expect(place(pins,c,a)).toEqual([c,a,b]);
  expect(place(pins,a,c)).toEqual([b,c,a]);
  expect(place(pins,d,b)).toEqual([a,d,b,c]);
  expect(place(pins,a,a)).toBe(pins);
  const grouped = place([], a, b, true, "Work");
  const extended = place(grouped, c, grouped[0], true);
  expect(extended[0]).toMatchObject({ name: "Work", items: [b,a,c] });
  expect(resolvePins(savePins(extended), new Map(pins.map(e => [e.id, e])))).toEqual(extended);
  expect(place(extended, b)).toEqual([expect.objectContaining({ items: [a,c] }), b]);
  expect(fold("Definições")).toBe("definicoes");
});

it("inherits the app radius, including zero, unless Start has its own override", () => {
  useStart.setState({ layout: "Windows Glass" });
  setStored("settings.radius", 12);
  const { container } = render(<StartMenu />);
  const panel = container.querySelector<HTMLElement>('[data-sparkdock-panel="start"]')!;
  expect(panel.style.borderRadius).toBe("12px");
  expect(panel.classList.contains("g-pop-up")).toBe(false);
  act(() => useStart.setState({ radius: 0 }));
  act(() => setStored("settings.radius", 32));
  expect(panel.style.borderRadius).toBe("0px");
  act(() => useStart.setState({ radius: null }));
  expect(panel.style.borderRadius).toBe("32px");
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
});

it("shows three shortcuts and opens the complete category with the plus button", async () => {
  useStart.setState({ layout: "Windows Glass" });
  const { container } = render(<StartMenu />);
  await screen.findByText("Folders");
  const more = container.querySelector<HTMLButtonElement>('[data-more="Other apps"]')!;
  expect(more.parentElement?.querySelectorAll("[data-entry]")).toHaveLength(3);
  fireEvent.click(more);
  expect(screen.getByText("Settings")).toBeTruthy();
  expect(screen.queryByText("Spotify")).toBeNull();
  expect(container.querySelector(".start-folder-enter")).toBeTruthy();
  fireEvent.click(screen.getByTitle("Back"));
  expect(container.querySelector(".start-folders")).toBeTruthy();
  act(() => useStart.setState({ folderLayouts: [] }));
  expect(container.querySelector(".start-folders")).toBeNull();
  expect(screen.getByText("Spotify")).toBeTruthy();
});

it("keeps Spotlight closed until a search or explicit browse request", async () => {
  useStart.setState({ layout: "Spotlight" });
  render(<StartMenu />);
  expect(screen.queryByText("Google Chrome")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "All apps" }));
  expect(await screen.findByText("Google Chrome")).toBeTruthy();
});

it("pages large libraries without mounting every launcher icon", async () => {
  const installed = () => Array.from({ length: 130 }, (_, i) => ({ ...SAMPLE_APPS[0], id: String(i), name: "Sample " + i }));
  mockService("apps", { installed });
  try {
    useStart.setState({ layout: "Launcher" });
    render(<StartMenu />);
    await screen.findByText("Sample 0");
    expect(screen.getAllByText(/^Sample /)).toHaveLength(24);
    fireEvent.click(screen.getByLabelText("Next"));
    expect(screen.getByText("Sample 24")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sample 129" } });
    expect(screen.getAllByText(/^Sample /)).toHaveLength(1);
    expect(screen.getByText("Sample 129")).toBeTruthy();
  } finally {
    mockService("apps", { installed: () => SAMPLE_APPS });
  }
});

it("clamps radius while retaining the original theme at 16", () => {
  expect([-1, 0, 8, 16, 32, 99, NaN].map(radiusScale)).toEqual([0, 0, 0.5, 1, 2, 2, 1]);
});
