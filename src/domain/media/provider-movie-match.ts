// So khớp phim giữa PhimAPI và nguồn phụ. Thà bỏ qua còn hơn phát nhầm phim:
// chỉ nhận khi tên trùng và năm (nếu cả hai bên đều có) trùng khớp.

export interface ProviderMovieIdentity {
  name: string;
  originName?: string;
  year?: number;
  // Tổng số tập dự kiến; 1 = phim lẻ.
  totalEpisodes?: number;
}

export function normalizeMovieTitle(value: string | undefined): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titleKeys(identity: ProviderMovieIdentity): Set<string> {
  return new Set([normalizeMovieTitle(identity.originName), normalizeMovieTitle(identity.name)].filter(Boolean));
}

export function hasMatchingTitle(primary: ProviderMovieIdentity, candidate: ProviderMovieIdentity): boolean {
  const primaryKeys = titleKeys(primary);
  return [...titleKeys(candidate)].some((key) => primaryKeys.has(key));
}

function isValidYear(year: number | undefined): year is number {
  return Number.isInteger(year) && (year as number) > 1900;
}

function isSeries(total: number | undefined): boolean | undefined {
  if (!Number.isFinite(total) || (total as number) <= 0) return undefined;
  return (total as number) > 1;
}

// Phim đã xác minh đầy đủ (chi tiết từ nguồn phụ) có phải cùng phim không.
export function isSameMovie(primary: ProviderMovieIdentity, candidate: ProviderMovieIdentity): boolean {
  if (!hasMatchingTitle(primary, candidate)) return false;
  if (isValidYear(primary.year) && isValidYear(candidate.year) && primary.year !== candidate.year) return false;
  const primarySeries = isSeries(primary.totalEpisodes);
  const candidateSeries = isSeries(candidate.totalEpisodes);
  if (primarySeries !== undefined && candidateSeries !== undefined && primarySeries !== candidateSeries) return false;
  return true;
}

// Không có năm ở cả hai phía thì chỉ tin khi đúng một ứng viên trùng tên.
export function pickSameMovie<T extends ProviderMovieIdentity>(primary: ProviderMovieIdentity, candidates: T[]): T | null {
  const matches = candidates.filter((candidate) => isSameMovie(primary, candidate));
  const yearVerified = matches.filter((candidate) => isValidYear(primary.year) && candidate.year === primary.year);
  if (yearVerified.length > 0) return yearVerified[0];
  return matches.length === 1 ? matches[0] : null;
}
