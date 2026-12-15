import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AlertHost } from "../../../automations/AlertHost";
import { notify, useAlerts } from "../../../automations/alerts";
import { notificationLogo, SAMPLE_LIST } from "./types";

afterEach(() => {
  cleanup();
  useAlerts.setState({ shown: [], held: [] });
});

it.each([undefined, "broken-photo"])("shows WhatsApp when the photo is %s and Windows supplies no logo", (image) => {
  const logo = notificationLogo(SAMPLE_LIST.items[0], {});
  const reply = vi.fn();
  notify({
    kind: "automation", source: "WhatsApp", title: "Ana", image, logo, silent: true,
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

it("uses the Steam badge when Windows has no notification logo", () => {
  const steam = { ...SAMPLE_LIST.items[0], aumid: "", appName: "Steam" };
  expect(notificationLogo(steam, {})).toMatch(/^data:image\/svg/);
  expect(notificationLogo(steam, { steam: "windows-logo" })).toBe("windows-logo");
});
