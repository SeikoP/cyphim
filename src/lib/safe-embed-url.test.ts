import { describe, expect, it } from "vitest";
import { toSafeEmbedUrl } from "./safe-embed-url";

describe("toSafeEmbedUrl", () => {
  it("giữ link http(s)", () => {
    expect(toSafeEmbedUrl(" https://e.example/x ")).toBe("https://e.example/x");
  });
  it("loại javascript:, data: và rỗng", () => {
    expect(toSafeEmbedUrl("javascript:alert(1)")).toBe("");
    expect(toSafeEmbedUrl("data:text/html,x")).toBe("");
    expect(toSafeEmbedUrl(undefined)).toBe("");
  });
});
