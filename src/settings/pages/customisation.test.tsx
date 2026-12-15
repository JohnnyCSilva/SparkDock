import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { applyAppearance } from "../../appearance/apply";
import { menuBackground, menuTint, playerColour, tileTint } from "../../appearance/player";
import { DEFAULT_SETTINGS, useSettings } from "../../core/store";
import { SAMPLE_NOW_PLAYING } from "../../widgets/media/samples";
import { DEFAULT_APPEARANCE, useAppearancePrefs } from "../keys";
import { AppearancePage } from "./AppearancePage";
import { MediaPage } from "./MediaPage";

vi.mock("../../appearance/glass/mockDesktop", () => ({ previewDesktopUrl: () => "" }));

afterEach(() => {
  cleanup();
  useSettings.setState(DEFAULT_SETTINGS, true);
  useAppearancePrefs.setState(DEFAULT_APPEARANCE, true);
});

it("keeps the previous per-tile choice until the player settings are changed", () => {
  expect(tileTint(DEFAULT_APPEARANCE, true)).toBe(true);
  expect(tileTint(DEFAULT_APPEARANCE, false)).toBe(false);
  expect(menuTint(DEFAULT_APPEARANCE)).toBe(false);
  expect(playerColour({ ...SAMPLE_NOW_PLAYING, active: false })).toBeUndefined();
  expect(playerColour({ ...SAMPLE_NOW_PLAYING, accent: null })).toBeUndefined();
  expect(playerColour({ ...SAMPLE_NOW_PLAYING, accent: "invalid" })).toBeUndefined();
});

it("controls the tile and menu independently and remembers the solid menu", () => {
  render(<MediaPage />);
  const click = (name: string) => fireEvent.click(screen.getByRole("switch", { name }));
  const master = "Album cover colour in the player";
  const prefs = useAppearancePrefs.getState;
  expect(screen.queryByRole("switch", { name: "Taskbar player" })).toBeNull();
  click(master);
  expect(tileTint(prefs(), false)).toBe(true);
  expect(menuTint(prefs())).toBe(true);
  expect(menuBackground("#ff6600", prefs().playerGradient)).toContain("linear-gradient");
  click("Taskbar player");
  click("Gradient menu");
  expect(tileTint(prefs(), true)).toBe(false);
  expect(menuTint(prefs())).toBe(true);
  click("Context menu");
  expect(screen.queryByRole("switch", { name: "Gradient menu" })).toBeNull();
  click("Context menu");
  click(master);
  expect(menuTint(prefs())).toBe(false);
  click(master);
  expect(menuBackground("#ff6600", prefs().playerGradient)).not.toContain("gradient");
  expect(prefs().albumArtAccent).toBe(false);
});

it("groups glass modes under macOS and only shows the two colour pickers for Clear", () => {
  render(<AppearancePage />);
  const pick = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByRole("radio", { name: "Light mode" }));
  expect(useSettings.getState().theme).toBe("ios-glass");
  pick("Clear");
  expect(screen.queryByText("Dark mode")).toBeNull();
  fireEvent.change(screen.getByLabelText("Custom widget colour"), { target: { value: "#fafafa" } });
  fireEvent.change(screen.getByLabelText("Custom icon colour"), { target: { value: "#334455" } });
  const prefs = useAppearancePrefs.getState();
  expect(prefs.widgetStyle).toBe("white");
  const el = document.createElement("div");
  applyAppearance({ ...prefs, theme: "clear", accent: "" }, el);
  expect(el.style.getPropertyValue("--clear-ink")).toBe("#334455");
  expect(el.style.getPropertyValue("--clear-widget")).toBe("#fafafa");
  pick("macOS");
  expect(useSettings.getState().theme).toBe("ios-glass");
  expect(screen.queryByLabelText("Custom widget colour")).toBeNull();
  applyAppearance({ ...prefs, theme: "ios-glass", accent: "" }, el);
  expect(el.style.getPropertyValue("--clear-ink")).toBe("");
  expect(el.style.getPropertyValue("--clear-widget")).toBe("");
});
