// @vitest-environment jsdom

import { act, render, waitFor } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RouteScrollRestoration } from "./RouteScrollRestoration";

describe("RouteScrollRestoration", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
    vi.stubGlobal("scrollTo", vi.fn((_x: number, y: number) => { window.scrollY = y; }));
  });

  it("restores the scroll position of each history entry after multiple navigation levels", async () => {
    const router = createMemoryRouter([{
      path: "/",
      element: <><RouteScrollRestoration /><Outlet /></>,
      children: [
        { path: "catalog", element: <div>Catalog</div> },
        { path: "movie", element: <div>Movie</div> },
        { path: "actor", element: <div>Actor</div> },
      ],
    }], { initialEntries: [{ pathname: "/catalog", key: "catalog-entry" }] });

    render(<RouterProvider router={router} />);
    window.scrollY = 840;
    await act(() => router.navigate("/movie"));
    window.scrollY = 260;
    await act(() => router.navigate("/actor"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 260));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 840));
  });
});
