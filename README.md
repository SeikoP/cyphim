# CyPhim (Tauri + React + TypeScript + TailwindCSS)

Du an da duoc khoi tao de dung chung UI cho:
- Desktop app (Tauri)
- Mobile web (responsive)
- Android app qua Tauri mobile

## Tinh nang da co

- React + TypeScript + TailwindCSS
- Phat HLS m3u8 (qua hls.js, fallback native HLS)
- Mo file local tu mobile web (input file)
- Mo file local tren desktop/Android bang Tauri dialog
- Service API typed trong `src/services/api.ts`
- Decode chuoi Unicode dang `\uXXXX` (vi du `\u1eef` -> `ữ`)
- Home page hien thi phim moi, nut "Xem them" de load them trang
- Movie detail page + danh sach tap, click tap de mo Player
- Player page co luu tien trinh xem vao localStorage va auto resume
- Tim kiem theo tu khoa voi debounce 500ms tren Header (dropdown + trang ket qua)
- Loc phim theo the loai / quoc gia, co phan trang
- Skill: Danh sach Yeu thich (luu localStorage)
- Skill: Tiep tuc xem (luu tien trinh theo tap, hien thi lai tren trang chu)
- Giao dien dark cinema style, nhan mau do, toi uu desktop/mobile

## Cau truc

- `src/`: UI React dung chung
- `src/services/api.ts`: ham goi API + parse/decode
- `src/pages/`: HomePage, MovieDetailPage, PlayerPage, SearchPage, CategoryPage
- `src-tauri/`: backend Tauri (Rust, capability, config)

## Chay du an

### Chay nhanh bang 1 lenh

- Desktop (live-reload): `npm run run:desktop`
- Desktop (release binary): `npm run run:desktop:release`
- Android: `npm run run:android`

Hai script nay nam trong `scripts/run-desktop.ps1` va `scripts/run-android.ps1`, tu dong set moi truong can thiet.

Luu y: app desktop/android dung `HashRouter` de dieu huong on dinh voi static bundle (duong dan dang `#/phim/...`).

### Cau hinh API cho Desktop/Android

App mac dinh su dung OPhim API. Ban co the tuy chinh base URL qua bien moi truong:

```bash
copy .env.example .env
```

Sau do sua `.env`:

```bash
VITE_OPHIM_BASE_URL=https://ophim19.cc
```

### Tai video tren Android

Luong Android toi uu nhat hien tai la `tai file ve may`, khong phat offline ben trong app.

- App uu tien nguon `embed` de resolve ra file media truc tiep
- Neu nguon cuoi van la `m3u8/HLS`, app se chan va bao ro khong ho tro tren Android
- File tai xong duoc luu vao thu muc `Downloads/CyPhim`

Chi tiet them o `docs/android-offline-resolver.md`.

### 1) Cai dat toolchain

Can cai:
- Node.js (khuyen nghi LTS 20+)
- Rust toolchain (`rustup`)
- Android Studio + Android SDK/NDK (neu build Android)

### 2) Cai dependency

```bash
npm install
```

### 3) Chay web/mobile web

```bash
npm run dev
```

### 4) Chay desktop (Tauri)

```bash
npm run tauri:dev
```

### 5) Khoi tao Android (lan dau)

```bash
npm run android:init
```

### 6) Chay Android

```bash
npm run android:dev
```

## Ghi chu

Moi UI nam trong `src/App.tsx` va responsive, nen co the dung lai cho desktop va mobile web.
