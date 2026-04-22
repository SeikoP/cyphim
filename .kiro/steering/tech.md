# Tech Stack

## Frontend Framework
- React 18 with TypeScript
- React Router DOM v6 with HashRouter (for static bundle compatibility)
- Vite as build tool and dev server

## Styling
- TailwindCSS 3 with custom cinema theme
- PostCSS with Autoprefixer
- Custom color palette: `cinema.*` tokens (bg, surface, accent, etc.)
- Responsive breakpoints: xs(360px), sm(640px), md(768px), lg(1024px), xl(1280px), 2xl(1536px)

## Desktop/Mobile Runtime
- Tauri 2.0 (Rust backend)
- Tauri plugins: dialog, notification
- Cross-platform: Windows, macOS, Linux, Android

## Backend Services
- Supabase for authentication and data persistence
- OPhim API (primary movie data source)
- Nguonc API (fallback)
- TMDB API (trending content)

## Video Streaming
- HLS.js for HLS video playback
- Native HLS fallback for Safari/iOS

## State Management
- React Context API (AuthContext, SettingsContext)
- LocalStorage for client-side persistence

## Testing
- Vitest for unit tests
- @testing-library/react for component testing
- Test files: `*.test.ts` or `*.test.tsx`

## Code Quality
- ESLint with TypeScript support
- TypeScript strict mode enabled
- React Hooks linting rules

## Common Commands

### Development
```bash
npm run dev              # Tauri desktop dev mode
npm run vite:dev         # Vite dev server only
npm run run:desktop      # Quick desktop dev (PowerShell script)
npm run android:dev      # Android dev mode
```

### Building
```bash
npm run build            # Build Tauri desktop app
npm run vite:build       # Build web bundle only
npm run android:build    # Build Android APK
```

### Testing & Quality
```bash
npm test                 # Run tests once
npm run test:watch       # Run tests in watch mode
npm run typecheck        # TypeScript type checking
npm run lint             # ESLint check
```

### Android Setup (First Time)
```bash
npm run android:init     # Initialize Android project
```

## Environment Variables

Required in `.env`:
- `VITE_API_BASE_URL` - Backend API endpoint
- `VITE_SUPABASE_URL` - Supabase project URL
- `VITE_SUPABASE_ANON_KEY` - Supabase anonymous key
- `VITE_TMDB_TOKEN` - TMDB API bearer token

Optional:
- `VITE_OPHIM_BASE_URL` - Override OPhim API base (default: https://ophim1.com)

## Build Configuration

- Vite dev server: `127.0.0.1:1420` (strict port)
- TypeScript target: ES2020
- Module resolution: Bundler
- JSX: react-jsx
