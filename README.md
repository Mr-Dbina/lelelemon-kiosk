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
- Production deployment, backup restore and rollback: see [Production runbook](#production-runbook).

## Production runbook

Hosting is Vercel (Next.js) with Neon PostgreSQL in Singapore. `vercel.json` pins functions to
`sin1` (Singapore) so every database query stays in-region. Monitoring is UptimeRobot. Nothing else.

### Environments

| Environment | URL                                  | Database                                           |
| ----------- | ------------------------------------ | -------------------------------------------------- |
| Local       | `http://localhost:3000`              | Dev/test Neon database (never production)          |
| Preview     | `https://<branch>-*.vercel.app`      | `preview` branch of the production Neon project    |
| Production  | `https://lelelemon-kiosk.vercel.app` | `production` branch of the production Neon project |

### Vercel environment variables

Names only. Paste values straight into Vercel > Project > Settings > Environment Variables; never into
the repo, a chat or a log. Use a different value per environment for every secret.

| Variable              | Production | Preview  | Notes                                                                |
| --------------------- | ---------- | -------- | -------------------------------------------------------------------- |
| `DATABASE_URL`        | Required   | Required | Neon **pooled** URL (host contains `-pooler`), `?sslmode=require`    |
| `AUTH_SECRET`         | Required   | Required | 32+ random characters, unique per environment                        |
| `KIOSK_API_KEY`       | Required   | Required | 16+ random characters, unique per environment                        |
| `NEXT_PUBLIC_APP_URL` | Required   | Required | Production URL; any valid `https://` URL on Preview (only validated) |

Do **not** add `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `FORCE_RESET_ADMIN` or a direct (unpooled) URL to
Vercel. The app never reads them; they are only for the one-off migrate and seed commands below, set
in your own PowerShell window. Leaving `FORCE_RESET_ADMIN=true` anywhere would let a later seed reset
the owner's password.

Generate a secret (run once per variable, paste the output into Vercel, then close the window):

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Auth notes: the admin session is an Auth.js v5 encrypted JWT set by the app's own login route, not
Auth.js route handlers, so `AUTH_URL` and `AUTH_TRUST_HOST` are not needed. Vercel builds with
`NODE_ENV=production`, so the cookie is `__Secure-` and `Secure` on Preview and Production.

Proxy notes: Vercel sets `x-forwarded-host` (used by the same-origin check, SEC-7) and
`x-forwarded-for` (used by the sync rate limit). Both work without configuration.

### Migrate and seed (run from your PC, never from the build)

Migrations need the Neon **direct** URL (host without `-pooler`): `prisma migrate deploy` takes an
advisory lock that the pooler's transaction mode does not keep. The schema reads only `DATABASE_URL`,
so set it to the direct URL for this one PowerShell window. A variable set in the shell wins over
`.env.local`. In the production Neon project the root (Production) branch is named `production`,
not `main`; Preview uses the `preview` branch.

```powershell
$env:DATABASE_URL = Read-Host "Neon DIRECT url"   # paste; not saved to history
npm run db:status                                  # check the printed host is the right Neon branch
npm run db:migrate                                 # prisma migrate deploy; forward only
$env:NODE_ENV = "production"                       # seed refuses the default password
$env:ADMIN_USERNAME = "admin"
$env:ADMIN_PASSWORD = Read-Host "Temporary admin password"
npm run db:seed                                    # catalog, settings, admin (must_change_password = true)
exit                                               # closes the window and forgets every value
```

Only `prisma migrate deploy` runs against Preview or Production. Never run `prisma migrate dev`,
`migrate reset`, `db push` or hand-written SQL there.

A fresh production database has `order_no` starting at 1 and **0 stock** for every ingredient, so
`/kiosk` shows "Not available" until stock is added in Admin > Inventory.

### Deploy procedure

1. Open a pull request. Vercel builds a Preview; CI runs lint, typecheck, unit tests, build, the
   bundle key check and `npm audit` (no secrets).
2. If the PR adds a migration, run the migrate commands above against the Neon `preview` branch,
   then smoke test the Preview.
3. If the PR adds a migration, run it against Production **before** merging (migrations are
   additive, so the old build keeps working). Then merge.
4. Vercel deploys `main` to Production. Run the smoke tests below.
5. On the kiosk, tap "Reload" when the update prompt appears (between orders). The service worker
   waits for that tap, so a deploy never drops a cart mid-order.

### Smoke tests

| Check                    | How                                                              | Expected                                                            |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| Health                   | `GET /api/v1/health`                                             | 200 `{"success":true,"data":{"status":"ok"}…}` (no DB query)        |
| Headers                  | `Invoke-WebRequest <url>/kiosk -Method Head` and read `.Headers` | CSP, `nosniff`, `DENY`, Referrer-Policy, Permissions-Policy, `Date` |
| Root redirect            | Open `/`                                                         | Lands on `/kiosk`                                                   |
| Kiosk offline sale       | Open `/kiosk`, enter key, go offline, sell one drink, go online  | Pending count goes to 0                                             |
| Forced credential change | Sign in to `/admin/login` with the seeded admin                  | Only Settings opens until username and password change              |
| Dashboard                | Admin > Dashboard                                                | Shows the synced order                                              |
| Stock-in                 | Admin > Inventory > Stock in                                     | Stock rises; drink becomes available on `/kiosk`                    |
| Prices                   | Admin > Prices, save one price                                   | `/kiosk` shows it after the next catalog sync                       |
| GCash QR                 | Admin > Settings, upload QR; kiosk GCash payment                 | QR shows (no CSP error in console)                                  |

`/api/v1/health` does not query the database. To confirm the deployment reaches Neon, call the
read-only `GET /api/v1/sync/catalog` with the `x-kiosk-key` header (200 with the seeded products), or
connect the kiosk once.

Run test sales on **Preview**. If a sale is ever made on Production before opening, void it in
Admin > Orders with reason "smoke test" so the day's totals stay correct (orders are never deleted).

### Kiosk key rotation (ADR-4)

1. Generate a new value; replace `KIOSK_API_KEY` in Vercel Production.
2. Redeploy Production (Deployments > latest > Redeploy) so the new value is live.
3. Sync until the pending count is 0 **before** step 2 if possible; queued orders are kept either way
   and sync after the new key is entered.
4. On the kiosk the setup screen appears (401). Enter the new key.

### Backup restore test (Neon)

Neon keeps point-in-time history. The window depends on the Neon plan (the free plan's window is
shorter than the 7 days in the Blueprint); check Project > Settings > Storage.

1. Neon Console > production project > Branches > Create branch, parent `production`, "Past data",
   pick a time a few minutes ago. Name it `restore-test-YYYYMMDD`.
2. Copy that branch's connection string and run a read-only count against it (for example
   `npm run db:status` with `DATABASE_URL` set to it in a throwaway window, or the Neon SQL Editor:
   `SELECT count(*) FROM orders;`).
3. Counts match what Production had at that time: restore works.
4. Delete the test branch. For a real restore, use Neon "Restore" on `production` (it keeps a backup
   branch of the state before the restore), then redeploy.

### Rollback test (Vercel Instant Rollback)

Test it on Preview or right after a harmless Production deploy, never during sales.

1. Vercel > Deployments, open the previous Production deployment > "Instant Rollback".
2. Check `/api/v1/health` and that the deployment URL now serves the older build.
3. Undo with "Promote" on the newer deployment. On the Hobby plan only the previous Production
   deployment can be rolled back to.

Rollback changes code only. Database migrations are forward only; to undo one, apply its `down.sql`
on a Neon branch first, then on `production`.

### UptimeRobot (DEP-1)

1. New monitor: HTTP(s), URL `https://lelelemon-kiosk.vercel.app/api/v1/health`, interval 5 minutes.
2. Keyword monitor (optional): keyword `"status":"ok"`.
3. Alert contact: owner's email. Alert after 2 failed checks.

The health route does not query the database, so the monitor does not keep Neon's compute awake
(free plan compute hours). A database outage shows up as errors on sync and admin, not on this check.

### Shop device install

1. On the shop tablet, open `https://lelelemon-kiosk.vercel.app/kiosk` in Chrome while online.
2. Menu > "Install app" (or "Add to Home screen"). Open it from the home screen icon.
3. Enter the kiosk key once.
4. Check persistent storage: open `chrome://inspect` from a PC, or in the app's DevTools console run
   `await navigator.storage.persisted()`; it should be `true` (installed PWAs usually get it).
5. Airplane mode on, close and reopen the app: the menu loads. Sell one drink; the pending count is 1.
6. Airplane mode off: the pending count goes to 0 and the order is in Admin > Orders.
7. Keep the pending count at 0 before closing each day. Never "Clear site data" for the app.

### After launch: `addonPricesCentavos`

`addonPricesCentavos` in the sync order payload is optional so orders queued by older kiosk builds
still sync. Make it required only when every kiosk has reloaded to the current build **and** its
pending count has been 0 at least once since. Then change the schema in a normal PR with tests.

### Incident response

| Symptom                        | Action                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| UptimeRobot alert / app down   | Check vercel-status.com; Instant Rollback the last deploy if it started after a deploy. |
| Errors on sync or admin only   | Neon Console > project status; Vercel > Logs (JSON lines, no secrets).                  |
| Kiosk offline                  | Keep selling; fix wifi; pending count clears once online.                               |
| Kiosk shows setup screen (401) | Key mismatch; enter the current `KIOSK_API_KEY`, or rotate it (above).                  |
| Sync 429                       | Rate limit (60/min/IP); the kiosk backs off and retries on its own.                     |
| Clock banner on kiosk          | Fix the tablet's date/time (automatic network time on).                                 |
| Wrong stock                    | Admin > Inventory > adjust with a note.                                                 |
| Lost admin password            | Run the seed (above) with `FORCE_RESET_ADMIN=true` set in that window only.             |
| Bad data change                | Neon restore to a branch at the time before; compare; then restore `production`.        |

## Build progress

See the Progress Tracker in `BLUEPRINT.md` (Doc 5, Section 4).
