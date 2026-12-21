# 0001: Post-launch audit, brief vs repo conflicts

- **Date:** 2026-12-21
- **Status:** accepted
- **Rule:** where the launch brief's product facts conflict with BLUEPRINT.md or the code, the repo wins. Conflicts are listed here and nothing was changed for them.

## Context

The launch brief assumed PR #8 was blocked. When the audit started, PR #8 was already merged (`9334aa6`) and Production was live. The owner chose a post-launch audit over a rebuild. The owner also chose to keep the repo's stock rule (first conflict below).

## Conflicts

| Brief says                                                                      | Repo does                                                                                                                                                                                                | Source                                                                                 |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Stock can never go negative; oversell blocked                                   | Offline sales are recorded even when they take server stock below zero (the drink was already handed over). Stock is a ledger with no stored balance. Order sync is atomic per order and duplicate-safe. | BLUEPRINT TRD API-1, `src/lib/sync/server.ts`, `tests/integration/sync.test.ts` FAIL-1 |
| Sales trend Week / Month / Year with "Show as table"                            | Dashboard range is 7 days / 30 days                                                                                                                                                                      | TRD API-5, `src/components/admin/dashboard.tsx`                                        |
| Inventory and Products merged into one page                                     | Separate `/admin/inventory` and `/admin/products` pages                                                                                                                                                  | `src/app/(admin)/admin/(shell)/`                                                       |
| Login with "Remember me"; password reset by changing a hashed env var in Vercel | Username + password with eye toggle, no "Remember me". Credentials live in the DB (Argon2id, forced change on first login, API-12). `ADMIN_*` env vars only seed the first user.                         | TRD API-3, API-12, `src/app/(admin)/admin/login/login-form.tsx`                        |
| Categories, ingredients CRUD, realistic demo seed with historical orders        | Series / products / variants / recipes from a developer seed (24 products, 18 ingredients). Ingredient and product CRUD were added in `a165e51`. There is no demo order seed.                            | TRD 3.1 Data Rules, `prisma/seed.ts`                                                   |

## Consequences

- No feature work came out of this audit. Any of the rows above needs a BLUEPRINT change and its own PR before it is built.
- Production holds only what the app needs: the admin user and the developer catalog. It has no demo orders.
