// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeProfile = vi.hoisted(() => ({
  uiProfile: "desktop",
}));

vi.mock("./components/Header", () => ({
  Header: () => <div data-testid="header" />,
  default: () => <div data-testid="header" />,
}));

vi.mock("./components/AppUpdatePrompt", () => ({
  AppUpdatePrompt: () => <div data-testid="app-update-prompt" />,
}));

vi.mock("./runtime/bootstrap/app-bootstrap", () => ({
  startAppRuntimeServices: () => () => {},
}));

vi.mock("./runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      device: runtimeProfile.uiProfile === "android-compact" ? "android" : "desktop",
      uiProfile: runtimeProfile.uiProfile,
    },
    capabilities: {
      offlineDownload: true,
    },
  }),
}));

import { AppShell } from "./App";

describe("AppShell layout", () => {
  beforeEach(() => {
    runtimeProfile.uiProfile = "desktop";
  });

  it("marks desktop sessions for expanded content width rules", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    const shell = container.querySelector(".cp-app-shell");
    expect(shell?.className).toContain("cp-app-shell--desktop");
    expect(shell?.className).not.toContain("cp-app-shell--android");
    expect(shell?.className).not.toContain("cp-app-shell--android-design");
  });

  it("keeps Android compact sessions on the Android shell rules", () => {
    runtimeProfile.uiProfile = "android-compact";

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    const shell = container.querySelector(".cp-app-shell");
    expect(shell?.className).toContain("cp-app-shell--android");
    expect(shell?.className).toContain("cp-app-shell--android-design");
    expect(shell?.className).not.toContain("cp-app-shell--desktop");
    expect(container.querySelector('[data-testid="app-update-prompt"]')).toBeTruthy();
  });

  it("keeps the global update prompt on desktop", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    expect(container.querySelector('[data-testid="app-update-prompt"]')).toBeTruthy();
  });

  it("keeps the Android player outside the design-system scope", () => {
    runtimeProfile.uiProfile = "android-compact";

    const { container } = render(
      <MemoryRouter initialEntries={["/player"]}>
        <AppShell />
      </MemoryRouter>
    );

    const shell = container.querySelector(".cp-app-shell");
    expect(shell?.className).toContain("cp-app-shell--android");
    expect(shell?.className).not.toContain("cp-app-shell--android-design");
  });
});
