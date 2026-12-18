# Mela Transit / YeneRoute

Landmark-based transit routing for Addis Ababa. Mobile-first PWA with English/Amharic support, transfer-aware routing, fare estimates, offline route caching, community queue reports, route submissions with moderation, and a PostgreSQL/PostGIS data layer.

## What is included

| Area | Files |
|---|---|
| Frontend | `app/`, `components/`, `public/` |
| Backend API | `app/api/**/route.ts` |
| Routing engine | `lib/routing.ts`, `lib/graph.ts`, `lib/queue.ts`, `lib/fare.ts` |
| Validation & integrity | `lib/validation.ts`, `lib/integrity.ts` |
| Data access | `lib/data-source.ts`, `lib/sources/file.ts`, `lib/sources/postgres.ts` |
| Seed data | `data/seed.json` (20 hubs/landmarks, 92 directed lines) |
| Database schema | `database/migrations/0001_init.sql` |
| Seed & validation scripts | `scripts/` |
| Tests | `tests/` |
| Product/technical plan | `IMPLEMENTATION_PLAN.md` |

## Run locally (file-backed demo mode)

Node.js 20+ and npm are required.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

With no `DATABASE_URL`, the app uses `data/seed.json` through `FileDataSource`. Reports and submissions are held in memory and reset when the server restarts. This mode is intentionally for development/demo only.

## Run with PostgreSQL + PostGIS

1. Create a PostgreSQL database with PostGIS available (Supabase or Railway work).
2. Copy `.env.example` to `.env.local` and set:

```env
DATABASE_URL=postgresql://user:password@host:5432/mela_transit
ADMIN_TOKEN=a-long-random-token
USER_HASH_SECRET=another-long-random-secret
PGSSL=true
```

3. Apply the schema:

```bash
psql "$DATABASE_URL" -f database/migrations/0001_init.sql
```

If you are using a hosted provider, you can paste the migration into its SQL editor instead.

4. Validate and apply the seed:

```bash
npm run validate:seed
npm run seed -- --apply
```

`npm run seed` without `--apply` is a dry run and will not modify the database. The script reads `.env.local` automatically.

5. Start the app:

```bash
npm run dev
```

## Scripts

```bash
npm run dev            # start development server
npm run build          # production build
npm run start          # start production server
npm run typecheck      # TypeScript check
npm test               # routing and integrity tests
npm run validate:seed  # validate seed.json
npm run seed -- --apply # replace DB contents with seed.json
```

## API

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/autocomplete?q=...&lang=en|am` | Landmark search; prioritizes major hubs. |
| `POST` | `/api/routes` | Find ranked routes. Body: `{ start, end, lang?, origin?, destination? }`. |
| `POST` | `/api/reports` | Queue/fare/closure report. Requires `idempotencyKey`. |
| `POST` | `/api/feedback` | Post-trip fare + wait feedback, plus optional boarding time (`observedAt`). |
| `POST` | `/api/submissions` | Submit a new line for moderation. |
| `GET` | `/api/admin/submissions?status=pending` | List submissions. Requires `x-admin-token`. |
| `POST` | `/api/admin/submissions` | Approve/reject with optimistic version check. Requires `x-admin-token`. |
| `GET` | `/api/health` | Data source, counts, integrity status. |

## Data integrity

Integrity is enforced at several layers:

- **Zod schemas** on every API body and on seed/submission data.
- **Graph validation** (`lib/integrity.ts`) checks duplicate ids, dangling node references, self-loops, non-positive fares/durations, missing bilingual boarding notes, implausible durations/fares, and connectivity warnings.
- **Database constraints**: primary keys, foreign keys, enums, check constraints, generated rate-limit buckets, unique idempotency keys.
- **Triggers**: PostGIS point synchronization, `updated_at`, report target existence validation.
- **Optimistic concurrency**: moderation uses `version` + `FOR UPDATE`.
- **Idempotency & rate limiting**: report submissions cannot be double-counted.
- **Privacy**: only an HMAC pseudonymous `user_hash` is stored; raw IP/location are never persisted.

## Routing model

The graph is directed. Nodes are landmarks/teras; edges are transit lines with mode, fare, duration, boarding notes, and Amharic conductor calls. Routing runs transfer-aware Dijkstra over state `(node, currentLine, transfersUsed)` with a maximum of two transfers. Three weight profiles produce the `fastest`, `cheapest`, and `fewest_transfers` cards; identical paths are merged with multiple badges.

Queue reports from the last 45 minutes add a weighted, recency-decayed wait estimate to edge durations. Walking access/egress legs are generated from optional GPS coordinates using haversine distance at ~80 m/min. Riders can also report the clock time they boarded a minibus, Higer, or Sheger bus; the latest boarding time from the past day is shown on the route card and each transit step.

## PWA / offline

- `public/manifest.webmanifest` + `public/sw.js` cache the app shell in production.
- Searched routes are saved to IndexedDB (`lib/offline-cache.ts`); when offline, the same start/destination/language combination is read from cache.
- Leaflet and OSM tiles load lazily inside the step view. The landmark step list works without tiles.

## Deployment notes

- Deploy to Vercel/Railway with the three environment variables above.
- Run the SQL migration and seed script before first production traffic.
- Keep `ADMIN_TOKEN` and `USER_HASH_SECRET` out of the repo.
- For Telegram Mini-App support (Phase 2), serve the same PWA inside Telegram WebView and validate `initData` server-side before trusting identity.

## Known limitations

- Queue reports and submissions in file mode are in-memory only.
- Seed coordinates are approximate landmark positions, not surveyed stops.
- Amharic speech synthesis depends on device voice support; the Weeyala card is text-first with speech as an enhancement.
- This repository was written without a Node runtime available in the authoring environment, so `npm install`, `npm run build`, and tests have not been executed here. Run `npm run typecheck && npm test` before deployment.
