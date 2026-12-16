// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MovieDetail } from "../../types/movie";
import { clearSupplementalSourceCache, loadSupplementalServers } from "./supplemental-sources";

const detail: MovieDetail = {
  movie: { slug: "dao-hai-tac", name: "Đảo Hải Tặc", origin_name: "One Piece", year: 1999, total_episodes: 1190 },
  episodes: [{ server_name: "Vietsub", server_data: [{ name: "Tập 01", slug: "tap-01", link_m3u8: "https://a/1.m3u8" }] }],
};
const primaryServers = [{ name: "Vietsub", items: detail.episodes[0].server_data ?? [] }];

const searchPayload = {
  status: "success",
  items: [
    { slug: "one-piece-live", name: "One Piece", original_name: "One Piece", total_episodes: 8 },
    { slug: "vua-hai-tac", name: "Vua Hải Tặc", original_name: "One Piece", total_episodes: 1200 },
  ],
};
const detailPayloads: Record<string, unknown> = {
  "one-piece-live": { movie: { slug: "one-piece-live", name: "One Piece", original_name: "One Piece", total_episodes: 8,
    category: { 3: { group: { name: "Năm" }, list: [{ name: "2023" }] } },
    episodes: [{ server_name: "Vietsub #1", items: [{ name: "1", slug: "tap-1", m3u8: "https://live/1.m3u8" }] }] } },
  "vua-hai-tac": { movie: { slug: "vua-hai-tac", name: "Vua Hải Tặc", original_name: "One Piece", total_episodes: 1200,
    category: { 3: { group: { name: "Năm" }, list: [{ name: "1999" }] } },
    episodes: [{ server_name: "Vietsub #1", items: [{ name: "1", slug: "tap-1", m3u8: "https://nc/1.m3u8", embed: "https://e/1" }] }] } },
};

function mockFetch(handler: (url: string) => unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const body = handler(String(input));
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  });
}

describe("loadSupplementalServers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearSupplementalSourceCache();
  });

  it("lấy server NguonC của đúng bộ phim và gắn nhãn nguồn phụ", async () => {
    mockFetch((url) => url.includes("/films/search") ? searchPayload : detailPayloads[url.split("/film/")[1]]);
    const servers = await loadSupplementalServers("dao-hai-tac", detail, primaryServers);
    expect(servers).toHaveLength(1);
    expect(servers[0].name).toBe("Vietsub #1 · Nguồn 2");
    expect(servers[0].items[0]).toMatchObject({ name: "Tập 01", slug: "tap-01", link_m3u8: "https://nc/1.m3u8", source: "nguonc" });
  });

  it("nguồn phụ bị chặn (trang HTML) thì trả rỗng, không ném lỗi", async () => {
    mockFetch(() => "<!DOCTYPE html><title>Attention Required! | Cloudflare</title>");
    await expect(loadSupplementalServers("dao-hai-tac", detail, primaryServers)).resolves.toEqual([]);
  });

  it("chỉ gọi mạng một lần cho mỗi phim khi chuyển tập", async () => {
    const fetchSpy = mockFetch((url) => url.includes("/films/search") ? searchPayload : detailPayloads[url.split("/film/")[1]]);
    await loadSupplementalServers("dao-hai-tac", detail, primaryServers);
    const calls = fetchSpy.mock.calls.length;
    await loadSupplementalServers("dao-hai-tac", detail, primaryServers);
    expect(fetchSpy.mock.calls.length).toBe(calls);
  });
});
