import { describe, expect, it } from "vitest";
import { CyphimRuntimeError, toRuntimeError } from "./errors";

describe("runtime errors", () => {
  it("preserves typed runtime errors", () => {
    const error = new CyphimRuntimeError({
      kind: "api",
      code: "ophim-http",
      message: "OPhim API lỗi 500",
      recoverable: false,
    });

    expect(toRuntimeError(error, { kind: "unknown", code: "fallback" })).toBe(error);
  });

  it("wraps unknown errors with typed metadata", () => {
    const error = toRuntimeError(new Error("Network failed"), {
      kind: "api",
      code: "fetch-failed",
      recoverable: true,
    });

    expect(error.kind).toBe("api");
    expect(error.code).toBe("fetch-failed");
    expect(error.message).toBe("Network failed");
    expect(error.recoverable).toBe(true);
  });
});
