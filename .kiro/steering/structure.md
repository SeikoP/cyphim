# Project Structure

## Root Directory

```
/
├── src/                    # React application source
├── src-tauri/              # Tauri (Rust) backend
├── supabase/               # Database migrations
├── scripts/                # Build and run scripts (PowerShell)
├── docs/                   # Project documentation
├── .kiro/                  # Kiro AI configuration
├── dist/                   # Build output (generated)
└── node_modules/           # Dependencies (generated)
```

## Source Directory (`src/`)

### Pages (`src/pages/`)
Full-page route components, one per route:
- `HomePage.tsx` - Landing page with new releases
- `MovieDetailPage.tsx` - Movie details and episode list
- `PlayerPage.tsx` - Video player with HLS streaming
- `SearchPage.tsx` - Search results page
- `CategoryPage.tsx` - Category/country filtered movies
- `WatchlistPage.tsx` - User's watchlist
- `HistoryPage.tsx` - Watch history
- `DownloadsPage.tsx` - Offline downloads
- `SettingsPage.tsx` - User settings
- `AuthPage.tsx` - Authentication (login/signup)
- `RankingPage.tsx` - Movie rankings

### Components (`src/components/`)
Reusable UI components:
- `Header.tsx` - Top navigation with search
- `MovieCard.tsx` - Movie thumbnail card
- `ContinueCard.tsx` - Resume watching card
- `TrendingSection.tsx` - TMDB trending movies section
- `SectionTitle.tsx` - Section header component
- `LoadingSkeleton.tsx` - Loading state placeholder
- `SettingsPanel.tsx` - Settings UI panel
- `NotificationPrefsPanel.tsx` - Notification preferences UI

### Services (`src/services/`)
Business logic and API integration:
- `api.ts` - Movie API client (OPhim, nguonc, TMDB)
- `fuzzySearch.ts` - Vietnamese text search utilities
- `library.ts` - Favorites and watch history management
- `watchlists.ts` - Watchlist CRUD operations
- `cloud.ts` - Cloud sync with Supabase
- `user-settings.ts` - User preferences management
- `notification-prefs.ts` - Notification settings
- `episode-notifier.ts` - Background episode checker
- `offline-downloads.ts` - Download management
- `trending.ts` - TMDB trending data fetching
- `*.test.ts` - Unit tests for services

### Contexts (`src/contexts/`)
React Context providers for global state:
- `AuthContext.tsx` - Authentication state and methods
- `SettingsContext.tsx` - User settings state

### Hooks (`src/hooks/`)
Custom React hooks:
- `useDebouncedValue.ts` - Debounce hook for search

### Library (`src/lib/`)
Core utilities and configuration:
- `supabase.ts` - Supabase client initialization
- `env.ts` - Environment variable helpers
- `ui-config.ts` - UI configuration constants

### Types (`src/types/`)
TypeScript type definitions:
- `movie.ts` - Movie data types and interfaces

### Test Setup (`src/test/`)
- `setup.ts` - Vitest global test configuration

## Tauri Backend (`src-tauri/`)

```
src-tauri/
├── src/
│   ├── main.rs           # Tauri entry point
│   └── lib.rs            # Rust library code
├── capabilities/         # Tauri permission manifests
├── icons/                # App icons
├── Cargo.toml            # Rust dependencies
└── tauri.conf.json       # Tauri configuration
```

## Database (`supabase/migrations/`)

SQL migration files in numbered order:
- `001_create_favorites.sql`
- `002_create_user_settings.sql`
- `003_enhance_watch_history.sql`
- `004_create_watchlists.sql`
- `005_create_notification_prefs.sql`

## Configuration Files

- `package.json` - Node dependencies and scripts
- `tsconfig.json` - TypeScript compiler config
- `vite.config.ts` - Vite bundler config
- `vitest.config.ts` - Test runner config
- `tailwind.config.cjs` - TailwindCSS theme config
- `postcss.config.cjs` - PostCSS config
- `eslint.config.js` - ESLint rules
- `.env` - Environment variables (not committed)
- `.env.example` - Environment variable template

## Naming Conventions

- **Components**: PascalCase (e.g., `MovieCard.tsx`)
- **Services**: camelCase (e.g., `fuzzySearch.ts`)
- **Types**: PascalCase interfaces (e.g., `Movie`, `MovieDetail`)
- **Hooks**: camelCase with `use` prefix (e.g., `useDebouncedValue`)
- **Constants**: UPPER_SNAKE_CASE (e.g., `API_BASE`)
- **CSS classes**: Tailwind utility classes, custom `cinema-*` tokens

## Import Patterns

- Absolute imports from `src/` root
- Group imports: external packages → internal modules → types
- Use named exports for components and utilities
- Default export only for page components and App.tsx

## File Organization Rules

- One component per file
- Co-locate tests with source files (`*.test.ts` next to `*.ts`)
- Keep services pure and framework-agnostic when possible
- Pages should be thin, delegating logic to services/hooks
- Shared types in `src/types/`, component-specific types inline
