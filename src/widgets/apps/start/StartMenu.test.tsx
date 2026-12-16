import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it } from "vitest";
import { radiusScale } from "../../../appearance/radius";
import { loadMocks, setMockLatency } from "../../../core/mock";
import { getStored, setStored } from "../../../core/store";
import { useDock } from "../../../dock/layout";
import { layouts, toggleStart, useStart } from "../../../dock/start";
import { ui, useDockUi } from "../../../dock/ui";
import { fold, place } from "./model";
import StartMenu from "./StartMenu";

beforeAll(async () => {
  setMockLatency(0);
  await loadMocks();
});

afterEach(() => {
  cleanup();
  ui.closeAll();
  setStored("apps.startPins", []);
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
  const ids = ["a","b","c"];
  expect(place(ids,"c","a")).toEqual(["c","a","b"]);
  expect(place(ids,"a","c")).toEqual(["b","c","a"]);
  expect(place(ids,"d","b")).toEqual(["a","d","b","c"]);
  expect(place(ids,"a","a")).toBe(ids);
  expect(fold("Definições")).toBe("definicoes");
});

it("clamps radius while retaining the original theme at 16", () => {
  expect([-1, 0, 8, 16, 32, 99, NaN].map(radiusScale)).toEqual([0, 0, 0.5, 1, 2, 2, 1]);
});
