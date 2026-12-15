import { describe, expect, it } from "vitest";
import { findNextPlayableEpisode, type PlayerServer } from "./playback-sources";

const ep = (n: number, link = true) => ({
  name: `Tập ${n}`,
  slug: `tap-${n}`,
  link_m3u8: link ? `https://cdn/${n}.m3u8` : "",
  link_embed: "",
});

const server = (items: ReturnType<typeof ep>[]): PlayerServer => ({ name: "Vietsub #1", items } as PlayerServer);

describe("findNextPlayableEpisode", () => {
  it("trả về tập kế tiếp", () => {
    expect(findNextPlayableEpisode(server([ep(1), ep(2), ep(3)]), "Tập 1", "tap-1")?.slug).toBe("tap-2");
  });

  it("bỏ qua tập chưa có link thay vì dừng autoplay", () => {
    expect(findNextPlayableEpisode(server([ep(1), ep(2, false), ep(3)]), "Tập 1", "tap-1")?.slug).toBe("tap-3");
  });

  it("tập cuối → không có tập tiếp", () => {
    expect(findNextPlayableEpisode(server([ep(1), ep(2)]), "Tập 2", "tap-2")).toBeNull();
  });

  it("không tìm thấy tập hiện tại → không đoán bừa tập tiếp", () => {
    expect(findNextPlayableEpisode(server([ep(1), ep(2)]), "Tập 9", "tap-9")).toBeNull();
  });

  it("khớp theo slug khi tên bị trùng/khác định dạng", () => {
    const items = [ep(1), ep(2), ep(3)];
    items[1] = { ...items[1], name: "Tập 01" };
    expect(findNextPlayableEpisode(server(items), "02", "tap-2")?.slug).toBe("tap-3");
  });
});
