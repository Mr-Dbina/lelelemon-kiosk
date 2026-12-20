# Lelelemon Kiosk

Offline-first ordering kiosk (PWA) and cloud admin dashboard for the Lelelemon lemonade shop.
The full spec is in [`BLUEPRINT.md`](./BLUEPRINT.md).

## Setup

Prerequisites: Node 20+ and npm.

```bash
npm install
cp .env.example .env.local   # then fill in every value
npm run dev                  # http://localhost:3000/kiosk
```

The server refuses to start if a required variable is missing or invalid, and the error names the variable.

## Scripts

| Command             | What it does                                     |
| ------------------- | ------------------------------------------------ |
| `npm run dev`       | Dev server (service worker disabled)             |
| `npm run build`     | Production build, including `public/sw.js`       |
| `npm start`         | Run the production build (service worker active) |
| `npm run lint`      | ESLint                                           |
| `npm run typecheck` | TypeScript, strict                               |
| `npm test`          | Vitest unit tests                                |
| `npm run format`    | Prettier                                         |

## Offline check

The service worker only runs in production builds. To test offline launch:

1. Run `npm run build` and then `npm start`.
2. Open `/kiosk` once while online.
3. Go offline (DevTools > Network > Offline) and reload. The page still loads.

## Endpoints

- `GET /api/v1/health` returns `{ "success": true, "data": { "status": "ok" }, "error": null }`.

## Build progress

See the Progress Tracker in `BLUEPRINT.md` (Doc 5, Section 4).
