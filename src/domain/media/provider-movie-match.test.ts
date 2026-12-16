import { describe, expect, it } from "vitest";
import { isSameMovie, normalizeMovieTitle, pickSameMovie } from "./provider-movie-match";

const onePiece = { name: "Đảo Hải Tặc", originName: "One Piece", year: 1999, totalEpisodes: 1190 };

describe("so khớp phim với nguồn phụ", () => {
  it("chuẩn hoá tên bỏ dấu, ký tự đặc biệt", () => {
    expect(normalizeMovieTitle("ONE PIECE: Đảo  Hải Tặc!")).toBe("one piece dao hai tac");
  });

  it("nhận đúng bộ anime One Piece theo tên gốc và năm", () => {
    expect(isSameMovie(onePiece, { name: "Vua Hải Tặc", originName: "One Piece", year: 1999, totalEpisodes: 1200 })).toBe(true);
  });

  it("không nhận bản live action cùng tên khác năm", () => {
    expect(isSameMovie(onePiece, { name: "One Piece (Live Action)", originName: "One Piece", year: 2023 })).toBe(false);
  });

  it("không nhận phim lẻ khi bên chính là phim bộ", () => {
    expect(isSameMovie(onePiece, { name: "One Piece", originName: "One Piece", totalEpisodes: 1 })).toBe(false);
  });

  it("ưu tiên ứng viên trùng năm khi có nhiều phim cùng tên", () => {
    const candidates = [
      { slug: "live", name: "One Piece", originName: "One Piece", year: 2023, totalEpisodes: 8 },
      { slug: "anime", name: "One Piece", originName: "One Piece", year: 1999, totalEpisodes: 1200 },
    ];
    expect(pickSameMovie(onePiece, candidates)?.slug).toBe("anime");
  });

  it("không đoán khi thiếu năm và có nhiều phim trùng tên", () => {
    const primary = { name: "Phim A" };
    expect(pickSameMovie(primary, [{ name: "Phim A" }, { name: "Phim A" }])).toBeNull();
    expect(pickSameMovie(primary, [{ name: "Phim A" }])).not.toBeNull();
  });
});
