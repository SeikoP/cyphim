# Tối ưu hóa tìm kiếm phim

## Tổng quan

Hệ thống tìm kiếm đã được tối ưu hóa để xử lý tìm kiếm tiếng Việt không chính xác và cung cấp bộ lọc năm linh hoạt.

## Các tính năng chính

### 1. Fuzzy Search (Tìm kiếm mờ)

Hỗ trợ tìm kiếm không chính xác cho tiếng Việt:

- **Chuẩn hóa text**: Tự động bỏ dấu, chuyển về lowercase, loại bỏ ký tự đặc biệt
- **Khớp từng phần**: Tìm kiếm theo từng từ riêng lẻ, không cần khớp hoàn toàn
- **Levenshtein Distance**: Tính độ tương đồng giữa các chuỗi
- **Word Match Percentage**: Tính % từ khớp giữa keyword và tên phim
- **Multi-variant Search**: Tự động thử nhiều biến thể của keyword

#### Ví dụ:
```
Tìm: "harry poter" → Tìm thấy "Harry Potter"
Tìm: "chu te nhan" → Tìm thấy "Chúa Tể Những Chiếc Nhẫn"
Tìm: "phim hanh dong" → Tìm thấy các phim có từ "hành động"
Tìm: "Anh Hùng Yếu Ớt" → Thử: "Anh Hùng Yếu Ớt", "anh hung yeu ot", "hero weak", "one punch man", "Anh Hùng", "Yếu Ớt"
```

### 2. Multi-Variant Search (Tìm kiếm đa biến thể)

Khi tìm kiếm, hệ thống tự động tạo và thử nhiều biến thể:

**Các biến thể được tạo:**
1. Keyword gốc: "Anh Hùng Yếu Ớt"
2. Không dấu: "anh hung yeu ot"
3. Từ đồng nghĩa: "hero weak", "one punch man"
4. Từng từ riêng: "Anh Hùng", "Yếu Ớt"
5. Hai từ đầu/cuối: "Anh Hùng", "Yếu Ớt"
6. Bỏ stop words: "Anh Hùng Yếu Ớt" (bỏ "phim", "tập", etc.)
7. Ghép liền: "anhhungyeuot"

**Từ điển đồng nghĩa tiếng Việt - Anh:**
- "anh hùng" → "hero", "superhero"
- "yếu ớt" → "weak", "one punch"
- "kinh dị" → "horror", "scary"
- "hành động" → "action"
- "tình cảm" → "love", "romance"
- Và nhiều hơn nữa...

**Chiến lược tìm kiếm:**
- Thử từng biến thể theo thứ tự
- Dừng lại khi tìm được >= 10 kết quả
- Giới hạn tối đa 8 biến thể để tối ưu performance
- Log các biến thể đã thử (console) để debug

### 3. Hỗ trợ viết tắt

Tự động nhận diện các từ viết tắt phổ biến:

```typescript
"hp" → "Harry Potter"
"lotr" → "Lord of the Rings" / "Chúa Tể Những Chiếc Nhẫn"
"got" → "Game of Thrones"
"aot" → "Attack on Titan" / "Shingeki no Kyojin"
"opm" → "One Punch Man" / "Anh Hùng Yếu Ớt"
```

### 4. Bộ lọc năm nâng cao

#### Lọc theo năm cụ thể
Chọn một năm từ dropdown để xem phim phát hành năm đó.

#### Lọc theo khoảng năm
Nhập "Từ năm" và "Đến năm" để lọc phim trong khoảng thời gian:
- Từ 2020 đến 2024 → Phim từ 2020-2024
- Chỉ nhập "Từ năm" 2020 → Phim từ 2020 trở về sau
- Chỉ nhập "Đến năm" 2020 → Phim trước 2020

### 5. Ranking Algorithm (Thuật toán xếp hạng)

Kết quả được xếp hạng theo độ liên quan:

**Điểm cao nhất (100 điểm):**
- Khớp chính xác tên tiếng Việt

**Điểm cao (80-90 điểm):**
- Khớp chính xác tên gốc
- Khớp viết tắt

**Điểm trung bình (30-70 điểm):**
- Tên bắt đầu bằng keyword
- Tên chứa keyword
- Fuzzy match với % từ khớp cao

**Điểm thấp (10-25 điểm):**
- Khớp từng từ riêng lẻ
- Tìm thấy trong tên diễn viên/đạo diễn
- Fuzzy match với % từ khớp thấp

**Bonus:**
- Phim mới hơn được ưu tiên (+0.5 điểm/năm, tối đa 15 điểm)

## Luồng tối ưu

### Luồng tìm kiếm

```
1. User nhập keyword
   ↓
2. Chuẩn hóa keyword (bỏ dấu, lowercase)
   ↓
3. Gọi API tìm kiếm (2 trang song song)
   ↓
4. Loại bỏ kết quả trùng lặp
   ↓
5. Áp dụng Ranking Algorithm
   ↓
6. Hiển thị kết quả theo điểm số
   ↓
7. User áp dụng bộ lọc (năm, loại, ngôn ngữ, quốc gia)
   ↓
8. Lọc và sắp xếp client-side
```

### Luồng lọc năm

```
1. Hiển thị dropdown với các năm có sẵn
   ↓
2. User chọn:
   - Năm cụ thể → Lọc phim năm đó
   - Khoảng năm → Nhập "Từ năm" và "Đến năm"
   ↓
3. Lọc client-side (không cần gọi API lại)
   ↓
4. Hiển thị số lượng phim sau khi lọc
```

## Cấu trúc code

### Files chính

- **`src/services/fuzzySearch.ts`**: Utilities cho fuzzy search
  - `normalizeText()`: Chuẩn hóa text
  - `calculateSimilarity()`: Tính độ tương đồng (Levenshtein)
  - `calculateWordMatchPercentage()`: Tính % từ khớp
  - `matchAbbreviation()`: Kiểm tra viết tắt
  - `fuzzyMatch()`: Tìm kiếm mờ tổng hợp

- **`src/services/api.ts`**: API và ranking
  - `searchMovies()`: Tìm kiếm phim
  - `rankSearchResults()`: Xếp hạng kết quả

- **`src/pages/SearchPage.tsx`**: Trang tìm kiếm
  - Bộ lọc theo loại, năm, ngôn ngữ, quốc gia
  - Sắp xếp theo liên quan, mới nhất, tên A-Z

- **`src/pages/CategoryPage.tsx`**: Trang danh mục
  - Bộ lọc năm (năm cụ thể hoặc khoảng năm)

## Performance

### Tối ưu hóa

1. **Parallel API calls**: Gọi 2 trang API song song để có nhiều kết quả
2. **Client-side filtering**: Lọc và sắp xếp trên client, không cần gọi API lại
3. **Memoization**: Sử dụng `useMemo` để cache kết quả lọc
4. **Debouncing**: Có thể thêm debounce cho input (đã có hook `useDebouncedValue`)

### Độ phức tạp

- **Ranking**: O(n × m) với n = số phim, m = số từ trong keyword
- **Levenshtein**: O(s1 × s2) với s1, s2 = độ dài chuỗi
- **Filtering**: O(n) với n = số phim

## Mở rộng trong tương lai

### Có thể thêm:

1. **Synonym matching**: Từ đồng nghĩa
   - "phim kinh dị" = "phim ma" = "horror"

2. **Typo correction**: Sửa lỗi chính tả
   - "harri poter" → "harry potter"

3. **Search history**: Lưu lịch sử tìm kiếm
   - Gợi ý từ khóa đã tìm

4. **Popular searches**: Từ khóa phổ biến
   - Hiển thị trending searches

5. **Advanced filters**: Bộ lọc nâng cao
   - Lọc theo rating, thời lượng, thể loại kết hợp

6. **Search suggestions**: Gợi ý tự động
   - Autocomplete khi gõ

## Testing

### Test cases cần kiểm tra:

1. Tìm kiếm chính xác: "Harry Potter"
2. Tìm kiếm không dấu: "harry potter"
3. Tìm kiếm sai chính tả: "harri poter"
4. Tìm kiếm từng phần: "harry"
5. Tìm kiếm viết tắt: "hp"
6. Tìm kiếm tiếng Việt: "chúa tể nhẫn"
7. Tìm kiếm tiếng Việt không dấu: "chua te nhan"
8. Lọc năm cụ thể: 2023
9. Lọc khoảng năm: 2020-2024
10. Kết hợp nhiều bộ lọc

## Kết luận

Hệ thống tìm kiếm hiện tại đã được tối ưu hóa để:
- Xử lý tìm kiếm tiếng Việt không chính xác
- Hỗ trợ fuzzy matching và viết tắt
- Cung cấp bộ lọc năm linh hoạt (năm cụ thể hoặc khoảng năm)
- Xếp hạng kết quả theo độ liên quan
- Performance tốt với client-side filtering

Luồng này đảm bảo user experience tốt nhất cho người dùng Việt Nam.
