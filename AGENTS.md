# AGENTS.md

Context for AI coding agents working in this repo (israelsoto.dev, a personal portfolio and technical blog).

## Priorities
- The owner's time should go into **blog content**. Keep infrastructure changes minimal, reliable, and low-maintenance.
- Don't redesign the public site. Don't add services, databases, or runtime dependencies unless asked.
- Analytics must stay privacy-conscious: no raw IPs, no fingerprinting, no visitor profiling.

## Stack
- Client: React 18 + Vite + Tailwind + shadcn/ui (`client/src`), routing with `wouter`, data with TanStack Query (default `queryFn` fetches `queryKey.join("/")`, `staleTime: Infinity`).
- Server: Express (`server/`), bundled with esbuild into `dist/index.js`. Production runs in Docker on EC2 (`.github/workflows/deploy.yml`) with `/app/data` mounted as a persistent volume.
- Shared code and types: `shared/` (import as `@shared/...`). Client alias is `@/` → `client/src`.
- Package manager in this repo is **npm** (`package-lock.json`, Dockerfile uses `npm ci`).

## Commands
- `npm run dev`: dev server (Express + Vite middleware)
- `npm run build`: client + server build, then writes `dist/last-updated.txt` (shown in the footer as "Last updated")
- `npm test`: unit tests with `node:test` via `tsx --test tests/*.test.ts` (no extra test dependency)
- `npm run check`: `tsc`. There are **pre-existing** type errors in `server/storage.ts` and the blog editor part of `client/src/pages/admin.tsx`. Don't add new ones.

## Persistence (no database)
- `CONTENT_DATA_DIR` (default `./data`): blog entries, images, resume, `site-content.json`.
- `BLOG_STORAGE_BACKEND=s3` + `S3_BUCKET`/`S3_PREFIX`: the same content goes to S3 instead (see `server/storage.ts`).
- Analytics: `ANALYTICS_DATA_DIR` (default `./data`) holds `visit_details.log` (JSONL), `unique_visit_count.txt`, and `analytics_salt.txt`.
- Admin auth: session cookie after `POST /api/admin/login` with `ADMIN_USERNAME` / `ADMIN_PASSWORD`. Use `requireAdmin()` in routes.

## Analytics (`server/analytics.ts`)
- Event types: `visit`, `interaction`, `download`, `contact`. Each event has `visitorId` (salted SHA-256 of IP), optional `sessionId` (client UUID in `sessionStorage`, see `client/src/lib/traffic-source.ts`), a country-only `location`, `source`, and `referrer` with no query string.
- Bot filtering happens at collection time in routes via `isBotUserAgent()`. Bot traffic is never written.
- `buildDashboard(events, days)` is a pure aggregation (tested), including a zero-filled `daily` series for the Overview chart. `GET /api/admin/analytics?days=7|30|90` serves it.
- Legacy log lines containing `ip` are migrated (hashed) on first init. Never write raw IPs again.
- GitHub/demo click classification uses `classifyInteraction()` (href host `github.com`, or `data-testid` tokens `github` / `live|demo|deployed`). Keep `data-testid`s on outbound project links.
- Admin UI: `client/src/components/admin/analytics-dashboard.tsx` (overview) plus the legacy event explorer in `pages/admin.tsx`.

## Front page content (`shared/site-content.ts`)
- Bundled defaults: `client/src/locales/en.json` and `es.json` (both must keep the same keys; a test enforces this).
- Admin edits are stored as **sparse overrides** `{ locales: { en: { "hero.title": "..." } }, sections: [{ id, visible }] }` via `PUT /api/admin/site-content`. `GET /api/site-content` is public.
- `SiteContentProvider` → `LanguageProvider` applies the overrides. `HomeSections` renders the configured order and visibility, and `Navigation` hides links to hidden sections.
- Hero images live in `media` (`HeroMedia`): banner/profile/side image URLs, profile center position (`profileX` 0-100%, `profileY` 0-130% of the banner box), `profileSize` px, and `bannerFocusY`. `normalizeHeroMedia()` clamps the values and only allows `/path` or `https://` URLs. The editor is `client/src/components/admin/hero-media-editor.tsx`, and uploads go through `uploadAdminImage()` (`client/src/lib/admin-upload.ts`).
- Editor UI: `client/src/components/admin/content-editor.tsx` (the "Front Page" tab), with a live preview built from the real section components.
- To add a new home section: create the component, add its id to `HOME_SECTION_IDS`, map it in `client/src/components/home-sections.tsx`, and add a locale group with the same name.

## Contact & visitor comments (`shared/comments.ts`)
- `POST /api/contact` takes `{ message, email ("" = anonymous), isPublic, website (honeypot), analyticsSessionId }`. It saves the question first, then emails it; an email failure is logged only.
- Storage: `comments.json` in `CONTENT_DATA_DIR` or S3. Writes are serialized through `mutateComments()` in `server/storage.ts`.
- `GET /api/comments` returns `toPublicComments()` output (consented, not hidden, no email). Admin endpoints: `GET/PATCH/DELETE /api/admin/comments[/:id]`. The UI is `client/src/components/admin/comments-admin.tsx`.
- Public section: `client/src/components/visitor-comments-section.tsx` (home section id `comments`).
- The old drizzle `contactMessages` table in `shared/schema.ts` is unused.

## Conventions
- TypeScript strict. Avoid `any` in new code.
- Explicit error handling in routes (`try/catch` with a JSON `{ message }` response).
- Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`...).
- Never commit secrets. `.env` is local only, and `.env.example` lists variable names.
