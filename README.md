# Lelelemon Kiosk

Offline-first ordering kiosk (PWA) and cloud admin dashboard for the Lelelemon lemonade shop.
The full spec is in [`BLUEPRINT.md`](./BLUEPRINT.md).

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

## Scripts

| Command              | What it does                                     |
| -------------------- | ------------------------------------------------ |
| `npm run dev`        | Dev server (service worker disabled)             |
| `npm run build`      | Production build, including `public/sw.js`       |
| `npm start`          | Run the production build (service worker active) |
| `npm run lint`       | ESLint                                           |
| `npm run typecheck`  | TypeScript, strict                               |
| `npm test`           | Vitest unit tests + schema check against the DB  |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`)       |
| `npm run db:seed`    | Upsert reference data and the admin account      |
| `npm run db:status`  | Show migration status                            |
| `npm run format`     | Prettier                                         |

## Offline check

The service worker only runs in production builds. To test offline launch:

1. Run `npm run build` and then `npm start`.
2. Open `/kiosk` once while online.
3. Go offline (DevTools > Network > Offline) and reload. The page still loads.

## Database

Prisma reads `DATABASE_URL` from `.env.local` through `prisma.config.ts`. Stock is always
`SUM(qty_delta)` over `stock_movements`; there is no stored balance.

- Some constraints live only as raw SQL in `prisma/migrations` (CHECKs, `uq_users_username` on
  `lower(username)`, the partial unique index on `stock_movements`). If `prisma migrate dev` ever
  generates `DROP` statements for them, delete those lines before applying.
- Each migration folder has a `down.sql`. Apply them newest first to roll back.
- The seed never overwrites an existing admin unless `FORCE_RESET_ADMIN=true`, and refuses to run in
  production with a missing or default `ADMIN_PASSWORD`.

## Endpoints

- `GET /api/v1/health` returns `{ "success": true, "data": { "status": "ok" }, "error": null }`.

## Build progress

See the Progress Tracker in `BLUEPRINT.md` (Doc 5, Section 4).
