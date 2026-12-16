import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AlertHost } from "../../../alerts/AlertHost";
import { notify, updateAlertImage, useAlerts } from "../../../alerts/alerts";
import { notificationLogo, SAMPLE_LIST } from "./types";

afterEach(() => {
  cleanup();
  useAlerts.setState({ shown: [], held: [] });
});

it.each([undefined, "broken-photo"])("shows WhatsApp when the photo is %s and Windows supplies no logo", (image) => {
  const logo = notificationLogo(SAMPLE_LIST.items[0], {});
  const reply = vi.fn();
  notify({
    kind: "system", source: "WhatsApp", title: "Ana", image, logo, silent: true,
    actions: [{ label: "Reply", primary: true, run: reply }, { label: "Clear", run: vi.fn() }],
  });
  const { container } = render(<AlertHost />);
  if (image) {
    expect(container.querySelectorAll("img")).toHaveLength(2);
    fireEvent.error(container.querySelector("img")!);
  }
  expect(container.querySelectorAll("img")).toHaveLength(1);
  expect(container.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/svg/);
  fireEvent.pointerEnter(screen.getByText("Ana").closest(".g-panel")!);
  expect(screen.getByRole("button", { name: "Clear" }).textContent).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Reply" }));
  expect(reply).toHaveBeenCalledOnce();
});

it("clears from the time row without hovering, opening the notification or replying", () => {
  const open = vi.fn(), clear = vi.fn(), reply = vi.fn();
  notify({
    kind: "system", source: "WhatsApp", title: "Ana", open, silent: true,
    actions: [{ label: "Reply", run: reply }, { label: "Clear", run: clear }],
  });
  render(<AlertHost />);
  const close = screen.getByRole("button", { name: "Clear" });
  expect(screen.getByText("now").nextElementSibling).toBe(close);
  fireEvent.click(close);
  expect(clear).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
  expect(reply).not.toHaveBeenCalled();
});

it("uses the Steam badge when Windows has no notification logo", () => {
  const steam = { ...SAMPLE_LIST.items[0], aumid: "", appName: "Steam" };
  expect(notificationLogo(steam, {})).toMatch(/^data:image\/svg/);
  expect(notificationLogo(steam, { steam: "windows-logo" })).toBe("windows-logo");
});

it("adds a late sender photo to the same toast without showing it again", () => {
  const key = "notification:7";
  const logo = notificationLogo(SAMPLE_LIST.items[0], {});
  const id = notify({ kind: "system", source: "WhatsApp", title: "Ana", key, logo, silent: true });
  const { container } = render(<AlertHost />);
  expect(container.querySelector("img")?.getAttribute("src")).toBe(logo);
  act(() => updateAlertImage(key, "sender-photo"));
  expect(container.querySelector("img")?.getAttribute("src")).toBe("sender-photo");
  expect(useAlerts.getState().shown.map((a) => a.id)).toEqual([id]);
  act(() => useAlerts.setState({ shown: [] }));
  act(() => updateAlertImage(key, "sender-photo"));
  expect(useAlerts.getState().shown).toHaveLength(0);
});
