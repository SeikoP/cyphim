/**
 * Fuzzy search utilities cho tìm kiếm tiếng Việt không chính xác
 */

/**
 * Chuẩn hóa text để so sánh: bỏ dấu, lowercase, loại bỏ ký tự đặc biệt
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tính độ tương đồng giữa 2 chuỗi (0-1)
 * Sử dụng Levenshtein distance
 */
export function calculateSimilarity(str1: string, str2: string): number {
  const s1 = normalizeText(str1);
  const s2 = normalizeText(str2);
  
  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;
  
  const matrix: number[][] = [];
  
  for (let i = 0; i <= s2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= s1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= s2.length; i++) {
    for (let j = 1; j <= s1.length; j++) {
      if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  const maxLen = Math.max(s1.length, s2.length);
  return 1 - matrix[s2.length][s1.length] / maxLen;
}

/**
 * Tính % từ khớp giữa keyword và text
 */
export function calculateWordMatchPercentage(keyword: string, text: string): number {
  const kwWords = normalizeText(keyword).split(/\s+/).filter(Boolean);
  const textWords = normalizeText(text).split(/\s+/).filter(Boolean);
  
  if (kwWords.length === 0) return 0;
  
  let matchCount = 0;
  for (const kwWord of kwWords) {
    for (const textWord of textWords) {
      // Khớp chính xác hoặc một từ chứa từ kia
      if (textWord === kwWord || textWord.includes(kwWord) || kwWord.includes(textWord)) {
        matchCount++;
        break;
      }
      
      // Fuzzy match với threshold 0.8
      if (calculateSimilarity(kwWord, textWord) >= 0.8) {
        matchCount++;
        break;
      }
    }
  }
  
  return matchCount / kwWords.length;
}

/**
 * Từ điển viết tắt phổ biến
 */
export const COMMON_ABBREVIATIONS: Record<string, string[]> = {
  "hp": ["harry potter"],
  "lotr": ["lord of the rings", "chu te nhung chiec nhan"],
  "got": ["game of thrones"],
  "bcs": ["better call saul"],
  "bb": ["breaking bad"],
  "sw": ["star wars"],
  "mcu": ["marvel cinematic universe"],
  "dceu": ["dc extended universe"],
  "tlou": ["the last of us"],
  "hotd": ["house of the dragon"],
  "aot": ["attack on titan", "shingeki no kyojin"],
  "fma": ["fullmetal alchemist"],
  "op": ["one piece"],
  "opm": ["one punch man", "anh hung yeu ot"],
};

/**
 * Từ điển từ đồng nghĩa tiếng Việt - tiếng Anh
 */
export const VIETNAMESE_SYNONYMS: Record<string, string[]> = {
  "anh hung": ["hero", "heroes", "sieu anh hung", "superhero"],
  "yeu ot": ["weak", "weakest", "one punch"],
  "ma": ["ghost", "horror", "kinh di"],
  "kinh di": ["horror", "scary", "ma"],
  "tinh cam": ["love", "romance", "romantic"],
  "hai huoc": ["comedy", "funny", "hai"],
  "hanh dong": ["action"],
  "phieu luu": ["adventure"],
  "vien tuong": ["fiction", "sci-fi", "khoa hoc"],
  "khoa hoc": ["science", "sci-fi", "vien tuong"],
  "than thoai": ["mythology", "myth", "than tien"],
  "lich su": ["history", "historical"],
  "chien tranh": ["war", "warfare"],
  "hinh su": ["crime", "criminal", "detective"],
  "bi an": ["mystery", "mysterious"],
  "tam ly": ["psychology", "psychological"],
  "gia dinh": ["family"],
  "hoc duong": ["school", "student"],
  "the thao": ["sport", "sports"],
};

/**
 * Kiểm tra xem keyword có phải là viết tắt và khớp với text không
 */
export function matchAbbreviation(keyword: string, text: string): boolean {
  const kw = normalizeText(keyword);
  const normalized = normalizeText(text);
  
  const fullNames = COMMON_ABBREVIATIONS[kw];
  if (!fullNames) return false;
  
  return fullNames.some(full => normalized.includes(full));
}

/**
 * Tìm kiếm mờ: trả về true nếu keyword khớp với text
 * với độ chính xác có thể điều chỉnh
 */
export function fuzzyMatch(keyword: string, text: string, threshold = 0.6): boolean {
  const kw = normalizeText(keyword);
  const normalized = normalizeText(text);
  
  // Khớp chính xác
  if (normalized.includes(kw)) return true;
  
  // Khớp viết tắt
  if (matchAbbreviation(keyword, text)) return true;
  
  // Khớp theo % từ
  if (calculateWordMatchPercentage(keyword, text) >= threshold) return true;
  
  // Khớp theo similarity
  if (calculateSimilarity(keyword, text) >= threshold) return true;
  
  return false;
}
