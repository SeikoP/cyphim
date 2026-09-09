// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useAndroidDiscoverySession } from "./android-discovery-session";

describe("useAndroidDiscoverySession", () => {
  beforeEach(() => sessionStorage.clear());

  it("khôi phục bộ lọc riêng của từng mục lịch sử", () => {
    const first = renderHook(() => useAndroidDiscoverySession(true, {
      sourceKind: "catalog",
      country: "",
    }, "entry-a"));

    act(() => first.result.current.patchSession({ country: "han-quoc" }));
    first.unmount();

    const second = renderHook(() => useAndroidDiscoverySession(true, {
      sourceKind: "catalog",
      country: "",
    }, "entry-b"));
    expect(second.result.current.session.country).toBe("");
    second.unmount();

    const restored = renderHook(() => useAndroidDiscoverySession(true, {
      sourceKind: "catalog",
      country: "",
    }, "entry-a"));
    expect(restored.result.current.session.country).toBe("han-quoc");
  });
});
