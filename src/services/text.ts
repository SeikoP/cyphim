export function decodeUnicode(str: string): string {
  if (!str) return "";
  return str.replace(/\\u([\dA-Fa-f]{4})/g, (_match, group: string) => String.fromCharCode(parseInt(group, 16)));
}

export function decodeHtmlEntities(value: string): string {
  if (!value) return "";
  if (typeof window === "undefined" || typeof document === "undefined") {
    return value;
  }

  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

export function stripHtmlTags(value: string): string {
  if (!value) return "";

  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+\n/g, "\n")
    .replace(/\n\s+/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeDescription(value: string): string {
  const unicodeDecoded = decodeUnicode(value || "");
  const entityDecoded = decodeHtmlEntities(unicodeDecoded);
  return stripHtmlTags(entityDecoded);
}

export function looksLikeEnglishText(value: string): boolean {
  const text = normalizeDescription(value);
  if (!text || text.length < 24) return false;

  const hasVietnameseChars = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(text);
  if (hasVietnameseChars) return false;

  const englishWordMatches = text.match(/\b(the|and|with|from|after|before|until|meets|helps|director|producer|family|love|story|young|old|life)\b/gi);
  const asciiLetterCount = (text.match(/[a-z]/gi) || []).length;
  return asciiLetterCount >= 20 && (englishWordMatches?.length || 0) >= 2;
}
