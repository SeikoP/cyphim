// @vitest-environment jsdom

import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeProfile = vi.hoisted(() => ({
  uiProfile: "desktop",
}));

const playerLifecycle = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
}));

const movieDetailLifecycle = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
}));

vi.mock("./components/Header", () => ({
  Header: () => <div data-testid="header" />,
  default: () => <div data-testid="header" />,
}));

vi.mock("./components/AppUpdatePrompt", () => ({
  AppUpdatePrompt: () => <div data-testid="app-update-prompt" />,
}));

vi.mock("./pages/PlayerPage", async () => {
  const React = await import("react");
  return {
    PlayerPage: () => {
      React.useEffect(() => {
        playerLifecycle.mounts += 1;
        return () => {
          playerLifecycle.unmounts += 1;
        };
      }, []);
      return <div data-testid="player-page" />;
    },
  };
});

vi.mock("./pages/MovieDetailPage", async () => {
  const React = await import("react");
  return {
    MovieDetailPage: () => {
      React.useEffect(() => {
        movieDetailLifecycle.mounts += 1;
        return () => {
          movieDetailLifecycle.unmounts += 1;
        };
      }, []);
      return <div data-testid="movie-detail-page" />;
    },
  };
});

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
    playerLifecycle.mounts = 0;
    playerLifecycle.unmounts = 0;
    movieDetailLifecycle.mounts = 0;
    movieDetailLifecycle.unmounts = 0;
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

  it("keeps the player mounted when only episode search params change", async () => {
    const router = createMemoryRouter([
      { path: "*", element: <AppShell /> },
    ], {
      initialEntries: ["/player?episodeSlug=tap-01"],
    });
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(playerLifecycle.mounts).toBe(1));
    await act(() => router.navigate("/player?episodeSlug=tap-02", { replace: true }));

    expect(playerLifecycle.mounts).toBe(1);
    expect(playerLifecycle.unmounts).toBe(0);
  });

  it("remounts other routes when their location changes", async () => {
    const router = createMemoryRouter([
      { path: "*", element: <AppShell /> },
    ], {
      initialEntries: ["/phim/movie-a"],
    });
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(movieDetailLifecycle.mounts).toBe(1));
    await act(() => router.navigate("/phim/movie-b"));

    expect(movieDetailLifecycle.mounts).toBe(2);
    expect(movieDetailLifecycle.unmounts).toBe(1);
  });
});
