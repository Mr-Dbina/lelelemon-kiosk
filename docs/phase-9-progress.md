# Phase 9 progress: post-launch audit (2026-12-21)

## Plan

1. Check tools and env (report SET/UNSET only); confirm local `DATABASE_URL` is the dev Neon branch.
2. Branch `chore/post-launch-audit` from `main` at `9334aa6` (PR #8 already merged).
3. Add `.gitattributes` to stop CRLF-only noise on Windows.
4. Run lint, typecheck, unit + integration (dev Neon), Playwright e2e, build and the bundle key check.
5. Close test gaps found during review (admin auth sweep for routes added after Phase 6).
6. Run a read-only Production smoke: HTTP status, security headers, Playwright render, read-only SQL, migrate status.
7. Record conflicts between the launch brief and the repo in `docs/decisions/0001-post-launch.md`.
8. Write the rollback note (below).
9. Push, open a PR, and wait for CI on the head SHA.
10. Gate 2, then merge with a merge commit, as in PR #7 and #8.

## Evidence (local, branch `chore/post-launch-audit`)

| Check                                                      | Result                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run lint`                                             | pass, 0 problems                                               |
| `npm run typecheck`                                        | pass                                                           |
| `npm test` (vitest, unit + integration on dev Neon branch) | 18 files, 149 tests pass, none skipped                         |
| `npm run test:e2e` (Playwright, local build)               | 22/22 pass                                                     |
| `npm run build`                                            | compiled successfully                                          |
| `npm run check:kiosk-key`                                  | key not found in 94 client files                               |
| SEC-8 admin auth sweep                                     | 21 handlers: 401 signed out, 403 while password change pending |

Existing proofs of atomic, duplicate-safe order sync: `tests/integration/sync.test.ts` "FAIL-1: concurrent pushes of the same order store it and its movements once" and "TEST-1: replaying a batch returns duplicates and creates no rows".

## Evidence (Production, read-only, 2026-12-21)

| Check                                                                | Result                                                                                           |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /api/v1/health`                                                 | 200                                                                                              |
| `GET /api/v1/sync/catalog` without a key / with a wrong key          | 401 / 401                                                                                        |
| `GET /admin` signed out                                              | 307 to `/admin/login?next=%2Fadmin`                                                              |
| `/admin/login`, `/kiosk`, `/favicon.ico`, `/icons/favicon.png`       | 200                                                                                              |
| Headers on `/admin/login` and `/kiosk`                               | CSP, HSTS (2y, preload), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy |
| Function region                                                      | `sin1` (`x-vercel-id` on `/admin/login`)                                                         |
| Playwright at 1280 and 390 px                                        | login split card + mascot and kiosk setup render; 0 console errors or warnings                   |
| Neon `production` (`ep-empty-cloud-biz7mp0l`), read-only transaction | `users`: admin, `must_change_password=false`; `products` 24; `orders` 0; `stock_movements` 0     |
| `prisma migrate status` on `production`                              | 7 migrations (0001 to 0007) applied, "Database schema is up to date"                             |

Not checked: `GET /api/v1/sync/catalog` with the real key. The key is stored only as a sensitive Vercel variable, and the local credentials file does not hold it.

## Rollback note

- **Current Production:** commit `9334aa6` (merge of PR #8). Vercel deployment `GeAHkgv9EHPCDu9LAe95ct5WH7su` (2026-12-21 14:57 UTC). An earlier build of the same commit is `7jQiy2qeExiiRrXQfZioJ9cuSQvT` (14:38 UTC).
- **No earlier Production build exists:** `1fc4512` and older carry no Vercel status, so a code rollback can only go to `7jQiy2…`, which is the same commit. After this audit merges, the rollback target is `GeAHkgv9…`.
- **Code rollback:** Vercel > project `lelelemon-kiosk` > Deployments > previous Production deployment > "Instant Rollback". This changes code only.
- **Database restore:** Neon > project `lelelemon-kiosk-prod` > branch `production` > Restore (point in time, 7-day window on the free plan). Restoring to a new branch first and comparing is the safe path. Migrations are forward-only. `down.sql` for 0006 and 0007 exists as guidance (README "Rollback test"). Never edit a migration that has run on Production; add a new one.
