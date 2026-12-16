import { describe, expect, it } from "vitest";
import { parseNguoncDetail } from "./nguonc-parsers";

const detail = (items: unknown[]) => ({
  movie: { slug: "a", name: "A", episodes: [{ server_name: "Vietsub", items }] },
});

describe("parseNguoncDetail", () => {
  it("bỏ link không phải http(s) để không chèn javascript:/data: vào iframe", () => {
    const result = parseNguoncDetail(
      detail([
        { name: "1", embed: "javascript:alert(1)", m3u8: "data:text/html,x" },
        { name: "2", embed: "https://e.example/2", m3u8: "https://cdn.example/2.m3u8" },
      ]),
    );
    expect(result?.servers[0].items).toHaveLength(1);
    expect(result?.servers[0].items[0]).toMatchObject({ name: "2", link_embed: "https://e.example/2" });
  });
});
