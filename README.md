# Lelelemon Kiosk

Offline-first ordering kiosk (PWA) and cloud admin dashboard for the Lelelemon lemonade shop.
The full spec is in [`BLUEPRINT.md`](./BLUEPRINT.md).

- `/kiosk`: staff point of sale. Works with no internet; orders queue on the device and sync later.
- `/admin`: owner dashboard (sales, restock list, inventory, prices, orders and voids, settings).
- `/` redirects to `/kiosk`.

## Setup

Prerequisites: Node 20+ and npm.

```bash
npm install
cp .env.example .env.local   # then fill in every value
npm run db:migrate           # apply prisma/migrations
npm run db:seed              # menu, ingredients, settings, admin (safe to re-run)
npm run dev                  # http://localhost:3000/kiosk
```

The server refuses to start if a required variable is missing or invalid, and the error names the variable.

Use `http://localhost:3000`, not a LAN IP: the admin session cookie is `Secure`, and browsers only
accept it over plain HTTP on `localhost`.

### Environment variables

Names only; values live in `.env.local` (gitignored) and are never committed or logged.

| Variable              | Used by                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`        | Prisma (PostgreSQL / Neon)                                                |
| `AUTH_SECRET`         | Admin session signing (32+ characters)                                    |
| `KIOSK_API_KEY`       | Sync API key (16+ characters), typed once on the kiosk setup screen       |
| `NEXT_PUBLIC_APP_URL` | Public base URL                                                           |
| `ADMIN_USERNAME`      | Seed only: initial admin                                                  |
| `ADMIN_PASSWORD`      | Seed only: initial admin password (forced change on first login)          |
| `FORCE_RESET_ADMIN`   | Seed only: `true` resets an existing admin's password to `ADMIN_PASSWORD` |

### First run

1. Open `/kiosk` and enter the kiosk key (the value of `KIOSK_API_KEY`). It is stored on the device
   only, never in the app bundle.
2. Open `/admin` and sign in with the seeded admin. You must set a new username and password before
   anything else opens.
3. In Admin > Inventory, stock in each ingredient. Drinks show "Not available" until their
   ingredients are in stock.
4. In Admin > Settings, upload the GCash QR (PNG, JPEG or WebP, up to 200 KB).

## Architecture

- Next.js 15 App Router, React 19, TypeScript, Tailwind CSS (theme tokens in `src/app/globals.css`,
  light and dark).
- PostgreSQL (Neon) through Prisma 6. Stock is always `SUM(qty_delta)` over `stock_movements`.
- Kiosk: Dexie (IndexedDB) holds the catalog snapshot, cart, outbox and pending stock movements.
  Serwist service worker (`src/sw.ts`) precaches the app shell; `/api/*` and `/admin` are network only.
- Sync (`src/lib/sync/engine.ts`): pushes the outbox to `POST /api/v1/sync/orders` in chunks of 25
  and pulls `GET /api/v1/sync/catalog`. Every request carries `x-kiosk-key`. Orders use a
  kiosk-generated UUID, so a retried push is stored once.
- Admin: Auth.js v5 encrypted JWT in an HttpOnly session cookie (12 h), Argon2id passwords, lockout after 5 failures, forced password
  change, same-origin check on mutations. Recharts draws the dashboard chart (admin only).

| Path                              | Contents                                                    |
| --------------------------------- | ----------------------------------------------------------- |
| `src/app/(kiosk)/kiosk`           | Kiosk route and layout (service worker update prompt)       |
| `src/app/(admin)/admin`           | Admin pages and login                                       |
| `src/app/api/v1`                  | Health, auth, sync and admin API routes                     |
| `src/components/{kiosk,admin,ui}` | UI components                                               |
| `src/lib`                         | Money (integer centavos), stock, auth, env, logger          |
| `src/lib/sync`                    | Kiosk storage, catalog, cart, order and sync client         |
| `src/lib/api`                     | Kiosk key check, origin check, rate limit, response helpers |
| `src/lib/admin`                   | Reporting, Manila dates, restock, QR checks                 |
| `prisma`                          | Schema, migrations (each with `down.sql`), seed             |
| `tests/{unit,integration,e2e}`    | Vitest and Playwright suites                                |

## Scripts

| Command                   | What it does                                                    |
| ------------------------- | --------------------------------------------------------------- |
| `npm run dev`             | Dev server (service worker disabled)                            |
| `npm run build`           | Production build, including `public/sw.js`                      |
| `npm start`               | Run the production build (service worker active)                |
| `npm run lint`            | ESLint                                                          |
| `npm run typecheck`       | TypeScript, strict                                              |
| `npm test`                | Vitest unit + integration (integration needs `DATABASE_URL`)    |
| `npm run test:coverage`   | Unit tests with the 90% coverage gate on `money.ts`, `stock.ts` |
| `npm run test:e2e`        | Playwright against a production build on port 3210              |
| `npm run check:kiosk-key` | Fails if the `KIOSK_API_KEY` value appears in client bundles    |
| `npm run db:migrate`      | Apply migrations (`prisma migrate deploy`)                      |
| `npm run db:seed`         | Upsert reference data and the admin account                     |
| `npm run db:status`       | Show migration status                                           |
| `npm run format`          | Prettier                                                        |

## Testing

- **Unit** (`tests/unit`, no database): money, recipe expansion, availability, restock sort,
  validation, sync client (fake IndexedDB), security helpers, Manila date math.
- **Integration** (`tests/integration`): every API route against the database in `DATABASE_URL`.
  Files run one at a time. Tests create only their own orders and throwaway `authtest-*` users,
  delete them afterwards and assert the row counts are back to baseline. They never touch the seeded
  admin. `order_no` is a sequence, so each run advances it.
- **End to end** (`tests/e2e`): Playwright builds and starts the app on port 3210. Kiosk specs mock
  the sync API with exact-path routes. `admin.spec.ts` and `admin-forced.spec.ts` use the real
  database and need `DATABASE_URL` and `KIOSK_API_KEY` (loaded from `.env.local`).
- **CI** (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests with coverage, build,
  the bundle key check and `npm audit`, with dummy env values and no secrets. Run integration and
  E2E locally before merging.

Full local gate:

```bash
npm run lint && npm run typecheck && npm test && npm run test:coverage && npm run build && npm run check:kiosk-key && npm run test:e2e && npm audit --audit-level=high
```

## Offline check

The service worker only runs in production builds. To test offline launch by hand:

1. Run `npm run build` and then `npm start`.
2. Open `/kiosk` once while online.
3. Go offline (DevTools > Network > Offline) and reload. The menu still loads, sales queue on the
   device and the pill shows the pending count. Back online, the queue syncs on its own.

## Database

Prisma reads `DATABASE_URL` from `.env.local` through `prisma.config.ts`.

- Some constraints live only as raw SQL in `prisma/migrations` (CHECKs, `uq_users_username` on
  `lower(username)`, the partial unique index on `stock_movements`). If `prisma migrate dev` ever
  generates `DROP` statements for them, delete those lines before applying.
- Each migration folder has a `down.sql`. Apply them newest first to roll back.
- The seed never overwrites an existing admin unless `FORCE_RESET_ADMIN=true`, and refuses to run in
  production with a missing or default `ADMIN_PASSWORD`.

## Endpoints

- `GET /api/v1/health` returns `{ "success": true, "data": { "status": "ok" }, "error": null }`.
- Sync (kiosk key, 60 requests a minute per IP): `GET /api/v1/sync/catalog`, `POST /api/v1/sync/orders`.
- Auth: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`.
- Admin (session): `/api/v1/admin/{dashboard,restock,inventory,inventory/movements,prices,orders,orders/:id/void,settings,settings/qr,account}`.

## Known limits

- The sync rate limit and login limit are in memory per server instance (best effort on serverless).
- Orders queued on the kiosk are lost if the browser's site data is cleared or the device is lost
  before they sync. Keep the pending count at 0 before closing the shop.
- One kiosk device is assumed (`device_id` defaults to `kiosk-1`).
- Production deployment, backup restore and rollback runbook: Phase 9 (see `BLUEPRINT.md` Doc 5).

## Build progress

See the Progress Tracker in `BLUEPRINT.md` (Doc 5, Section 4).
