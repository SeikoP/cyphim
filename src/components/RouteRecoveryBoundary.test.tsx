// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RouteRecoveryBoundary } from "./RouteRecoveryBoundary";

function ExplodingRoute() {
  throw new Error("Boom route");
  return null;
}

describe("RouteRecoveryBoundary", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("captures route errors and can reset on a new key", () => {
    const onError = vi.fn();
    const { rerender } = render(
      <RouteRecoveryBoundary resetKey="first" onError={onError}>
        <ExplodingRoute />
      </RouteRecoveryBoundary>
    );

    expect(onError).toHaveBeenCalledWith({ message: "Boom route" });
    expect(screen.queryByText("still here")).toBeNull();

    rerender(
      <RouteRecoveryBoundary resetKey="second" onError={onError}>
        <div>still here</div>
      </RouteRecoveryBoundary>
    );

    expect(screen.getByText("still here")).toBeTruthy();
  });
});
