# LELELEMON KIOSK — PROJECT BLUEPRINT

## G. Global Header

### G.1 Project Info

| Field | Value |
|---|---|
| Product name | Lelelemon Kiosk |
| Type | Web app (PWA): offline-first kiosk + cloud admin dashboard |
| Author | Chris (Lelelemon) |
| Version | 1.5 |
| Last updated | 2026-12-21 |
| Status | Approved |

### G.2 Assumptions Register

| # | Type | Item | Doc | Impact if wrong |
|---|---|---|---|---|
| A1 | Assumption | One kiosk device in v1 | Doc 1 | Multi-device sync needs per-device keys and conflict review |
| A2 | Assumption | Kiosk is staff-operated (staff taps the order), not customer self-service | Doc 1 | UI needs self-service wording, larger type, no cash change flow |
| A3 | Assumption | Prices default to M ₱49 / L ₱59 / add-on ₱10 until the owner edits them | Doc 1 | Wrong revenue totals until edited in admin |
| A4 | Assumption | All money stored as integer centavos (PHP) | Doc 4 | Rounding errors and float drift |
| A5 | Constraint | Kiosk must sell with no internet; admin is cloud-hosted | Doc 2 | Kiosk becomes unusable during outages |
| A6 | Constraint | Single admin role, seeded as `admin` / `12345678`, forced change on first login | Doc 2 | Public admin page with known default password |
| A7 | Assumption | Recipes are seeded by the developer in v1; the owner edits prices and stock only | Doc 1 | Owner needs a recipe editor screen |
| A8 | Assumption | Ingredient units: cups = `pc`, liquids = `ml`, yakult = `bottle`, nata/jelly = `serving` | Doc 4 | Wrong unit conversion on stock-in |
| A9 | Constraint | Hosting on free tiers: Vercel Hobby + Neon. Owner chose Hobby as a personal project; Hobby terms forbid commercial use | Doc 2 | Account flagged or limits change; upgrade path is Vercel Pro or Cloudflare Workers |
| A10 | Assumption | Device is unknown (PC or tablet), so the kiosk is a PWA | Doc 2 | A native app would be needed for hardware features |
| A11 | Assumption | Internet returns at least once per shift | Doc 2 | Dashboard stays stale; orders remain queued on the device |
| A12 | Assumption | GCash is a static QR image plus staff confirmation; no payment API | Doc 1 | Automatic payment verification needs an integration |
| A13 | Assumption | One order = one payment; no split payment | Doc 1 | Split-tender flow needed |
| A14 | Assumption | Timezone Asia/Manila for business-day grouping | Doc 2 | Daily sales grouped on the wrong day |
| A15 | Assumption | Browser storage is persistent on the kiosk; user grants it on first run | Doc 2 | Queued sales can be evicted by the OS |
| A16 | Constraint | Kiosk key is entered once at device setup (SCR-12) and stored in IndexedDB; it is never in the JS bundle | Doc 2 | Rotating the key requires re-entering it on the device |

### G.3 Glossary

| Term | Meaning |
|---|---|
| Kiosk | The staff-facing order screen running as an installed PWA |
| Admin | The cloud dashboard used by the owner |
| Outbox | Local queue of completed orders not yet accepted by the server |
| Ledger | Append-only `stock_movements` table; stock is its sum |
| Snapshot | Ingredient stock totals downloaded from the server |
| Variant | One product at one size (M or L) with its own price and recipe |
| Add-on | Nata de coco or fruit jelly, +₱10, consumes one serving |
| Recipe | Ingredient quantities consumed by one variant |
| Sync | Push queued orders, then pull catalog and stock snapshot |
| PAID | Order completed and paid; the only live order status |
| VOIDED | Order reversed by the admin; stock movements reversed |
| Centavo | 1/100 PHP; all money is an integer of centavos |
| Velocity | Average units sold per day for an item, used for restock order |
| Catalog version | Monotonic integer; kiosk refetches when it differs from its cache |

---

# DOC 1: PRODUCT REQUIREMENTS DOCUMENT (PRD)

## 1. Overview

### 1.1 Product Summary

Lelelemon Kiosk is an offline-first ordering app for a lemonade shop. Staff tap drinks on a kiosk tablet or PC, take cash or GCash payment, and complete the order. Every completed order deducts cups, lemonade base, flavor, yakult, nata, and jelly from stock. The owner opens a cloud dashboard from anywhere to see sales, a sales trend line, and which items need restocking.

### 1.2 Problem Statement

- **Current situation:** orders are taken by hand and stock is tracked mentally or on paper.
- **Pain points:** stock runs out mid-shift without warning; sales totals are guessed; a manual count takes time; a cloud-only POS stops working when the shop wifi drops.
- **Why now:** the shop is live with a real client and a fixed menu of 24 drinks, so the stock model is knowable and the losses from untracked cups and bases are real.

### 1.3 Target Users

| Persona | Description | Main need | Tech comfort |
|---|---|---|---|
| Primary: Staff | Takes orders at the kiosk during shop hours | Finish an order in under 30 seconds without internet | Medium |
| Secondary: Owner / Admin | Owns the shop, checks sales and stock from phone or laptop | Know today's sales and what to restock, from anywhere | Medium |
| Admin (system) | Single account, seeded and renamed by the owner | Protected access to sales, stock, and prices | Medium |

### 1.4 Scope

**In scope (v1):**
- Kiosk menu by series, size M/L, add-on nata/jelly, cart.
- Cash payment with change calculation; GCash static QR with staff confirmation.
- Automatic ingredient deduction per order from recipes.
- Item shows "Not available" when any ingredient is short.
- Full offline selling with a local outbox and idempotent sync.
- Admin login with forced password change on first use.
- Admin dashboard: sales today, order count, sales line graph, top sellers.
- Restock list sorted by sales velocity.
- Inventory page: stock levels, stock-in, movement log.
- Prices page: edit variant and add-on prices.
- Settings: change username and password, upload GCash QR.
- Order list with void (reverses stock).

**Out of scope (not in v1):**
- GCash payment verification API.
- Thermal receipt printing.
- Laundry-style statuses ("Not Paid", "In Progress").
- Multi-branch, multiple kiosks, staff accounts.
- Loyalty, discounts, refunds to GCash.
- Recipe editor for the owner (developer-seeded in v1).

### 1.5 Platform and Tech Context

- **Platform:** responsive web app installed as a PWA; kiosk route for staff, admin route for the owner.
- **Stack (chosen in Intake I.4, option B modified for hybrid):** Next.js 15 + TypeScript + Tailwind, PWA service worker, IndexedDB via Dexie on the kiosk, PostgreSQL + Prisma in the cloud, Auth.js, Recharts, Vercel + Neon free tiers. Reason: one codebase, offline selling, owner access from anywhere.
- **Stack options rejected:** A (Next.js + Postgres only) fails offline; C (Supabase) same internet dependency; Windows mini-PC with SQLite locks the device and cannot give remote admin.
- **Existing code or services:** none. Palette and fonts are reused from the owner's existing inventory repo.
- **Hosting / deployment target:** Vercel (app + admin), Neon (PostgreSQL). Kiosk installs the PWA from the Vercel URL once, then runs offline.
- **Users at launch:** 1 kiosk, 1 admin.

### 1.6 Assumptions and Open Questions

See G.2 (A1 to A15). No blocking question remains.

### 1.7 Glossary

See G.3.

---

## 2. Goals and Objectives

### 2.1 Product Goal

Let staff sell every drink with no internet, while the owner sees accurate sales and stock from anywhere.

### 2.2 Objectives

| ID | Objective | Measure | Target |
|---|---|---|---|
| OBJ-1 | Fast order entry | Time from first tap to completed order | under 30 s for a 2-drink order |
| OBJ-2 | No lost sales offline | Orders lost during an internet outage | 0 |
| OBJ-3 | Accurate stock | Difference between ledger and physical count per shift | at most 2 units |
| OBJ-4 | Fresh owner view | Delay from order to dashboard visibility once online | under 60 s |
| OBJ-5 | Zero double deduction | Duplicate stock movements from a retried sync | 0 |

### 2.3 Non-Goals

- Replacing GCash as the payment processor.
- Accounting-grade reports, BIR receipts, or tax filing.
- Forecasting demand beyond a 7-day velocity average.
- Managing multiple shops.

### 2.4 Priorities

1. Never lose an order or double-deduct stock.
2. Correct stock math.
3. Speed of order entry.
4. Dashboard clarity.
5. Visual polish.

---

## 3. Requirements

### 3.1 User Stories

#### Epic A: Kiosk ordering

**US-1 (P0):** As staff, I want to tap a drink, a size, and an add-on, so that the cart matches what the customer ordered.
- **Acceptance criteria:**
  - [ ] Given the menu is loaded, when staff taps a drink, then size options M and L appear with prices.
  - [ ] Given a size is chosen, when staff taps nata and/or jelly, then ₱10 is added per chosen add-on per drink (both allowed).
  - [ ] Given an item is in the cart, when staff changes its quantity, then the total updates immediately.
- **Edge cases:** ingredient out of stock hides the drink; tapping the same drink twice adds quantity 2; cart survives a page reload.

**US-2 (P0):** As staff, I want to enter cash received and see the change, so that I give the right change.
- **Acceptance criteria:**
  - [ ] Given a total of ₱98 and cash ₱100, when staff confirms, then change shows ₱2.
  - [ ] Given cash less than the total, then the confirm button is disabled.
  - [ ] Given the order completes, then the cash and change values are stored with the order.
- **Edge cases:** exact cash; large bill; decimal input rejected.

**US-3 (P0):** As staff, I want to show the GCash QR and confirm payment, so that GCash orders are recorded.
- **Acceptance criteria:**
  - [ ] Given GCash is chosen, then the QR image from settings is shown at a readable size.
  - [ ] Given staff taps "Payment received", then the order is saved as PAID.
  - [ ] Given no QR image is configured, then the screen shows a setup message and cash remains available.
- **Edge cases:** QR image missing; screen rotated; staff cancels back to cart.

**US-4 (P0):** As the owner, I want every completed order to deduct ingredients, so that stock reflects sales.
- **Acceptance criteria:**
  - [ ] Given a Lemon Soda Medium with nata, then 1 cup M, 180 ml base, 30 ml flavor, 1 nata serving are deducted.
  - [ ] Given a Yakult Large, then 1 cup L, 250 ml base, 40 ml flavor, 1 yakult bottle are deducted.
  - [ ] Given an order is voided, then the same quantities are added back once.
- **Edge cases:** recipe missing an ingredient; same ingredient in two cart lines; zero-quantity recipe row.

**US-5 (P0):** As staff, I want out-of-stock drinks marked "Not available", so that I do not sell what cannot be made.
- **Acceptance criteria:**
  - [ ] Given any required ingredient has less stock than the recipe needs, then the drink shows "Not available" and cannot be added.
  - [ ] Given stock is restocked and the kiosk syncs, then the drink becomes available again.
  - [ ] Given the kiosk is offline, then availability is computed from the cached snapshot minus queued sales.
- **Edge cases:** add-on out of stock; stock exactly equal to the recipe need; stale snapshot.

**US-6 (P0):** As staff, I want to keep selling with no internet, so that the shop never stops.
- **Acceptance criteria:**
  - [ ] Given the device is offline, then orders complete locally and appear in a pending count.
  - [ ] Given internet returns, then queued orders upload automatically without staff action.
  - [ ] Given the same order uploads twice, then it is stored once and stock is deducted once.
- **Edge cases:** app closed mid-queue; storage full; clock skew; very long outage.

#### Epic B: Admin dashboard

**US-7 (P0):** As the owner, I want a dashboard with sales and a trend line, so that I know if sales are going up or down.
- **Acceptance criteria:**
  - [ ] Given orders exist, then today's total, order count, and average order value are shown.
  - [ ] Given a 7-day or 30-day range, then the line graph plots daily totals for that range.
  - [ ] Given no sales today, then the cards show ₱0 and the graph shows an empty state, not an error.
- **Edge cases:** a day with zero sales inside the range; timezone boundary; unsynced kiosk orders.

**US-8 (P0):** As the owner, I want a restock list sorted by what sells fastest, so that I restock the right items first.
- **Acceptance criteria:**
  - [ ] Given stock and 7-day sales, then each ingredient shows stock left and days remaining.
  - [ ] Given the list, then items below their threshold are sorted by days remaining ascending.
  - [ ] Given an ingredient has no sales, then it appears last.
- **Edge cases:** ingredient with zero threshold; division by zero velocity; stock negative after an adjustment.

**US-9 (P0):** As the owner, I want an inventory page with stock-in and a log, so that stock stays correct.
- **Acceptance criteria:**
  - [ ] Given the inventory page, then every ingredient shows quantity, unit, and status (full/low/out).
  - [ ] Given a stock-in of 500 ml lemonade base, then the movement is logged with time and note.
  - [ ] Given the log, then sale, stock-in, adjustment, and void movements are distinguishable.
- **Edge cases:** negative stock-in rejected; zero amount rejected; very large amount.

**US-10 (P0):** As the owner, I want to edit prices, so that the menu matches the shop.
- **Acceptance criteria:**
  - [ ] Given the prices page, then every variant and add-on price is editable.
  - [ ] Given a saved price, then the kiosk shows it after the next sync.
  - [ ] Given an invalid price (negative, non-integer centavos), then saving is blocked with a message.
- **Edge cases:** price change while an order is open; two rapid saves.

**US-11 (P0):** As the owner, I want to change my username and password and upload the GCash QR, so that access stays mine.
- **Acceptance criteria:**
  - [ ] Given the seeded admin logs in, then a password change is forced before any other page opens.
  - [ ] Given a new password under 8 characters, then it is rejected.
  - [ ] Given a new QR image, then the kiosk shows it after the next sync.
- **Edge cases:** wrong current password; image too large; upload of a non-image.

**US-12 (P1):** As the owner, I want to void a mistaken order, so that sales and stock are corrected.
- **Acceptance criteria:**
  - [ ] Given an order, when the owner voids it with a reason, then status becomes VOIDED.
  - [ ] Given a void, then stock movements are reversed exactly once.
  - [ ] Given a voided order, then it is excluded from sales totals and shown as voided in the list.
- **Edge cases:** void an already voided order; void while kiosk is offline; void an order not yet synced.

### 3.2 Functional Requirements

| ID | Requirement | Priority | Related stories |
|---|---|---|---|
| FR-1 | The kiosk shall list active products grouped by series with size prices | P0 | US-1 |
| FR-2 | The kiosk shall support nata and/or jelly per drink at ₱10 each (both allowed, each at most once), quantity follows drink quantity | P0 | US-1 |
| FR-3 | The kiosk shall compute totals in integer centavos | P0 | US-1, US-2 |
| FR-4 | The kiosk shall require cash received ≥ total before completing | P0 | US-2 |
| FR-5 | The kiosk shall display the configured GCash QR image full-screen | P0 | US-3 |
| FR-6 | The kiosk shall save every completed order locally before any network call | P0 | US-6 |
| FR-7 | The kiosk shall deduct recipe quantities per order item at completion | P0 | US-4 |
| FR-8 | The kiosk shall mark a drink unavailable when any ingredient is short | P0 | US-5 |
| FR-9 | The kiosk shall queue unsynced orders and retry with backoff | P0 | US-6 |
| FR-10 | The server shall accept an order idempotently by order UUID | P0 | US-6 |
| FR-11 | The server shall reject sync requests without the kiosk key | P0 | US-6 |
| FR-12 | The admin shall show sales totals and a daily line graph | P0 | US-7 |
| FR-13 | The admin shall rank restock items by days remaining | P0 | US-8 |
| FR-14 | The admin shall record stock-in and adjustment movements with author | P0 | US-9 |
| FR-15 | The admin shall edit variant and add-on prices | P0 | US-10 |
| FR-16 | The admin shall force a password change on first login | P0 | US-11 |
| FR-17 | The admin shall store and serve the GCash QR image | P0 | US-11 |
| FR-18 | The admin shall void an order and reverse its movements once | P1 | US-12 |
| FR-19 | The kiosk shall show an offline banner and pending order count | P0 | US-6 |
| FR-20 | The system shall store a price snapshot on each order item | P0 | US-7, US-10 |
| FR-21 | The kiosk shall require the kiosk key to be entered once in a setup screen before syncing, and store it locally, never in the app bundle | P0 | US-6 |
| FR-22 | The server shall recompute order totals and change from stored prices and reject mismatches | P0 | US-2, US-6 |

### 3.3 Non-Functional Requirements

| ID | Category | Requirement | Target |
|---|---|---|---|
| NFR-1 | Performance | Kiosk tap-to-cart response | under 100 ms locally |
| NFR-2 | Performance | Sync of 200 queued orders | under 5 s on 4G |
| NFR-3 | Security | Admin auth, Argon2 hashing, kiosk key on sync | see SEC-1 to SEC-12 |
| NFR-4 | Reliability | Offline selling; no order lost on crash | 100% of completed orders persist locally |
| NFR-5 | Scalability | Orders per day; history retained | 500/day, 3 years |
| NFR-6 | Accessibility | WCAG 2.1 AA; touch targets ≥ 56 px on kiosk | pass |
| NFR-7 | Compatibility | Chrome/Edge 120+, Safari 17+, 1024×768 and up | pass |
| NFR-8 | Privacy | No customer PII stored; admin credentials only | pass |
| NFR-9 | Maintainability | TypeScript strict, tests for money and stock logic | pass |

### 3.4 Data Requirements

**Entities:**

| Entity | Key fields | Relationships |
|---|---|---|
| User | id, username, password_hash, must_change_password | has many stock_movements |
| Series | id, name, sort_order | has many products |
| Product | id, series_id, name, is_active | has many variants |
| Variant | id, product_id, size, price_centavos | has many recipe rows, order items |
| Ingredient | id, name, unit, low_threshold | has many recipes, movements |
| Recipe | variant_id, ingredient_id, qty | belongs to variant and ingredient |
| Addon | id, name, price_centavos, ingredient_id | has many order_item_addons |
| Order | id, order_no, total_centavos, payment_method, status | has many items, movements |
| OrderItem | id, order_id, variant_id, unit_price_centavos, qty | has many addons |
| StockMovement | id, ingredient_id, qty_delta, reason, order_id | belongs to ingredient |

- **Data sources:** kiosk orders (device), admin stock-in and price edits (cloud).
- **Retention:** orders and movements kept 3 years; no deletion in v1.
- **Sensitive data:** admin password hash only. No customer names, no phone numbers.

### 3.5 Integrations and APIs

| Service | Purpose | Required? | Notes |
|---|---|---|---|
| Neon PostgreSQL | Cloud database | Yes | Free tier, connection pooling |
| Vercel | Hosting for app and admin | Yes | Free tier |
| GCash | Payment | Yes, manual | Static QR image; staff confirms; no API |
| Thermal printer | Receipts | No | Out of scope v1 |

### 3.6 Constraints and Dependencies

- **Technical:** kiosk must work with no network; admin must be reachable from anywhere; one codebase.
- **Budget / time:** free tiers only; build in phases.
- **Dependencies:** owner supplies GCash QR image and final prices; recipes seeded by developer.

### 3.7 Build Order

1. Foundation: Next.js, Tailwind tokens, PWA, config, health endpoint.
2. Database: Prisma schema, migrations, seed catalog and recipes.
3. Auth: admin login, forced password change, session.
4. Kiosk core: menu, cart, cash, GCash, local persistence, stock deduction.
5. Sync: push orders, pull catalog and snapshot.
6. Admin: dashboard, restock, inventory, prices, settings, orders.
7. Hardening: security controls, offline edge cases.
8. Testing and polish.
9. Deployment.

---

## 4. User Experience

### 4.1 UX Principles

- One screen, one job: menu → cart → payment → done.
- Big touch targets; staff uses it standing up.
- Offline is normal, not an error state; show it quietly.
- Never block a sale on a network call.
- Numbers the owner acts on (days remaining, top sellers) come first.

### 4.2 Information Architecture

```
Kiosk (staff, no login)
├── Menu (series tabs, drink grid)
├── Cart
│   ├── Cash payment
│   └── GCash payment
└── Order complete

Admin (login)
├── Dashboard
├── Inventory
├── Prices
├── Orders
└── Settings
```

**Navigation:** kiosk uses a top series tab bar and a sticky cart bar. Admin uses a left sidebar (drawer on mobile).

### 4.3 Key User Flows

**Flow 1: Cash order**
1. Staff taps drink → size → add-on → "Add to cart".
2. Staff taps "Checkout" → "Cash".
3. Staff enters cash received → change shown.
4. Staff taps "Complete order".
5. Order saved locally as PAID, stock deducted locally, receipt-style confirmation shown.
- **Success:** confirmation with order number and change.
- **Failure paths:** cash below total (blocked); storage write fails (error, order not marked complete).

**Flow 2: GCash order**
1. Staff taps "GCash" at checkout.
2. QR image shown with total.
3. Customer pays; staff taps "Payment received".
4. Order saved as PAID with method GCash.
- **Failure paths:** QR not configured (message, cash still available); staff cancels (back to cart, nothing saved).

**Flow 3: Offline shift**
1. Kiosk loses internet; banner shows "Offline — orders saved on this device".
2. Orders complete normally; pending count increases.
3. Internet returns; outbox flushes automatically.
4. Banner clears; pending count reaches 0.
- **Failure paths:** sync rejected (retry with backoff, banner shows "Sync paused"); duplicate push (ignored by server).

**Flow 4: Owner restocks**
1. Owner logs in, opens Dashboard, sees restock list.
2. Opens Inventory, taps "Stock in" on lemonade base, enters 5000 ml.
3. Saves; stock and status update; log records the movement.
- **Failure paths:** invalid amount rejected; session expired (re-login, return to page).

**Flow 5: Owner changes price**
1. Opens Prices, edits Lemon Soda Large to ₱65, saves.
2. Catalog version increments.
3. Kiosk syncs and shows ₱65.
- **Failure paths:** invalid price blocked; kiosk offline keeps old price until sync (accepted, order stores snapshot).

**Flow 6: Void an order**
1. Owner opens Orders, finds the order, taps "Void", enters a reason.
2. Status becomes VOIDED; movements reversed; totals exclude it.
- **Failure paths:** already voided (blocked); offline kiosk does not see the void (accepted).

### 4.4 Screen Specifications

**Screen: SCR-1 Kiosk Menu**
- **Purpose:** pick drinks fast.
- **Entry points:** PWA launch, "New order" after completion.
- **Elements:** series tabs, drink grid (name, price from, availability badge), cart bar (count, total, Checkout), offline banner.
- **Actions:** tap drink → size sheet; tap cart → SCR-2.
- **States:** Loading (skeleton grid), Empty (no active products: "No menu yet. Sync or add products."), Error (cache missing and offline: "Menu not downloaded. Connect once to load."), Success, Unavailable (grey card, "Not available").
- **Related stories:** US-1, US-5, US-6.

**Screen: SCR-2 Cart**
- **Purpose:** confirm items, quantities, total; choose payment.
- **Elements:** line items with qty +/-, remove, add-on label, total, "Cash", "GCash", "Back to menu".
- **States:** Empty (returns to menu), Success, Error (total mismatch guard).
- **Related stories:** US-1, US-2, US-3.

**Screen: SCR-3 Cash Payment**
- **Purpose:** enter cash, show change.
- **Elements:** total, cash input with quick amounts (₱50/₱100/₱200/₱500/₱1000), change display, "Complete order", "Cancel".
- **States:** Invalid (cash < total, button disabled), Success, Error (save failed: "Order not saved. Try again.").
- **Related stories:** US-2.

**Screen: SCR-4 GCash Payment**
- **Purpose:** show QR, confirm payment.
- **Elements:** total, QR image (min 320 px), "Payment received", "Cancel".
- **States:** Missing QR ("No GCash QR set. Ask the owner, or take cash."), Success.
- **Related stories:** US-3.

**Screen: SCR-5 Order Complete**
- **Purpose:** confirm and reset.
- **Elements:** order number, total, change (cash), payment method, pending-sync indicator, "New order" (auto-focus, 8 s auto-return).
- **States:** Success, Offline-saved ("Saved on device — will sync").
- **Related stories:** US-2, US-6.

**Screen: SCR-6 Admin Login**
- **Purpose:** protect admin.
- **Elements:** username, password, "Sign in", error message.
- **States:** Invalid credentials, Locked (5 failures, 15 min), Forced change redirect.
- **Related stories:** US-11.

**Screen: SCR-7 Admin Dashboard**
- **Purpose:** sales health at a glance.
- **Elements:** cards (sales today, orders today, average order), range toggle 7d/30d, sales line chart, top 5 drinks, restock list (top 5 by days remaining), last sync time.
- **States:** Loading (skeletons), Empty (no sales yet: "No sales recorded yet"), Error (retry), Stale (kiosk not synced for > 12 h: banner).
- **Related stories:** US-7, US-8.

**Screen: SCR-8 Inventory**
- **Purpose:** see and correct stock.
- **Elements:** ingredient table (name, qty, unit, status, threshold), "Stock in" per row, "Adjust" per row, movement log (last 50), filter by reason.
- **States:** Empty (no ingredients), Error, Success toast.
- **Related stories:** US-9.

**Screen: SCR-9 Prices**
- **Purpose:** edit prices.
- **Elements:** grouped by series, variant rows with M/L price inputs, add-on prices, "Save changes", unsaved-changes guard.
- **States:** Validation error, Saved toast, Error.
- **Related stories:** US-10.

**Screen: SCR-10 Orders**
- **Purpose:** review and void.
- **Elements:** date filter, table (order no, time, items, total, method, status), row detail, "Void" with reason dialog.
- **States:** Empty, Error, Voided row styling.
- **Related stories:** US-12.

**Screen: SCR-11 Settings**
- **Purpose:** account and QR.
- **Elements:** username, current password, new password, confirm, QR upload with preview, save buttons.
- **States:** Validation error, Saved toast, Forced-change banner.
- **Related stories:** US-11.

### 4.5 Visual and Interaction Guidelines

- **Style:** warm, clean, product-led; lemon yellow only for primary action and active state.
- **Colors:** tokens in Part B Section 2 (from the owner's existing repo).
- **Typography:** Fredoka for the wordmark and headings; Inter for UI and numbers.
- **Spacing:** 4 px scale; kiosk padding 24 px; admin 32 px.
- **Components:** large tap cards, sheets, toasts, tables.
- **Motion:** 150 ms ease-out on press and panel changes; none on the kiosk grid.
- **Dark mode:** supported on admin; kiosk light-first with dark available.
- **References:** owner's Lelelemon inventory repo.

### 4.6 Content and Copy

- **Tone:** plain, short, friendly.
- **Key messages:** "Tap a drink to start", "Not available", "Offline — orders saved on this device", "Payment received".
- **Languages:** English (v1). Taglish is a later option.

### 4.7 Accessibility and Responsiveness

- Keyboard and screen-reader support on admin; kiosk optimized for touch but still focusable.
- Contrast per Part B Section 2; focus ring 2 px.
- Breakpoints: kiosk 1024 px and up (landscape tablet), admin 360 to 1440 px.

---

## 5. Success Metrics

### 5.1 North Star Metric

Orders completed per shift with zero lost sales and zero stock corrections caused by the system.

### 5.2 Metrics Table

| ID | Metric | Definition | Baseline | Target | How measured | Timeframe |
|---|---|---|---|---|---|---|
| M-1 | Order time | First tap to PAID | unknown | under 30 s | manual timing, 20 orders | week 1 |
| M-2 | Offline sales kept | Orders completed offline and synced later | n/a | 100% | outbox count vs server count | weekly |
| M-3 | Duplicate deductions | Duplicate movements per order | n/a | 0 | DB check query | weekly |
| M-4 | Stock accuracy | Ledger vs physical count | unknown | within 2 units | shift-end count | weekly |
| M-5 | Sync latency | Order to dashboard | n/a | under 60 s | synced_at - created_at | weekly |
| M-6 | Admin use | Owner opens dashboard per week | 0 | 5+ | login log | month 1 |

### 5.3 Launch Criteria (Definition of Done for v1)

- [ ] All P0 stories pass acceptance criteria.
- [ ] Offline test passes: 50 orders queued with network off, all synced once.
- [ ] Duplicate sync test passes.
- [ ] Admin password change is forced on first login.
- [ ] No Critical or High failure without a passing test.
- [ ] Deployed at the Vercel URL; kiosk installed on the shop device.
- [ ] README with install and recovery steps.

### 5.4 Measurement Plan

- **Tracking:** order timestamps, synced_at, movement log. No third-party analytics.
- **Review cadence:** owner checks dashboard daily; developer reviews metrics weekly for month 1.

### 5.5 Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Device storage cleared | Medium | Critical | Request persistent storage; show pending count; sync every 60 s online |
| Kiosk key leaked | Low | High | Env-only key, rotate, server validates |
| Owner forgets to restock | High | Medium | Restock list with days remaining |
| Free tier limits | Low | Medium | Small data volume; upgrade path documented |
| Recipe drift from real drink | Medium | High | Developer updates seed; stock counts audited weekly |

---

# DOC 2: TECHNICAL REQUIREMENTS DOCUMENT (TRD)

## 1. Technical Overview

### 1.1 Summary

One Next.js 15 App Router app serves two surfaces: `/kiosk` (PWA, offline-first, local IndexedDB) and `/admin` (cloud, authenticated). Kiosk orders are written to IndexedDB and pushed to `/api/v1/sync/orders` when online. The server writes orders and stock movements to PostgreSQL in idempotent transactions. The admin reads sales and billed stock from PostgreSQL.

### 1.2 Technical Goals

| ID | Goal | Source | Measurable target |
|---|---|---|---|
| TR-1 | Kiosk works with no network | NFR-4 | Full order flow passes with network disabled |
| TR-2 | Idempotent sync | NFR-3, OBJ-5 | Replaying a batch creates 0 new rows |
| TR-3 | Fast local interaction | NFR-1 | under 100 ms tap-to-cart |
| TR-4 | Ledger-based stock | OBJ-3 | Stock = SUM(qty_delta); no stored balance |
| TR-5 | Admin reachable anywhere | A5 | HTTPS URL, 99.5% target (Vercel) |
| TR-6 | Safe money math | NFR-9 | Integer centavos only; unit tests |

### 1.3 Scope

- **Technically in scope:** PWA shell, Dexie local DB, sync API, admin API, Auth.js, PostgreSQL schema, Recharts dashboard, tests, CI, deploy config.
- **Technically out of scope:** payment APIs, push notifications, file storage service, native shells.

### 1.4 Assumptions, Constraints, and Open Questions

See G.2. No open questions.

### 1.5 Glossary

See G.3.

---

## 2. Architecture and Stack

### 2.1 Architecture Style

One modular monolith (Next.js) with two route groups and a shared `lib/`. Kiosk is an offline-first client with its own local store; server is the cloud source of truth for catalog, prices, and stock totals. No microservices.

### 2.2 System Diagram

```
[Kiosk PWA (tablet/PC)]
  UI (React) --> Dexie DB (catalog cache, outbox, local movements)
     |                    |
     | online only        | every 60s / on reconnect / after order
     v                    v
  POST /api/v1/sync/orders   GET /api/v1/sync/catalog?version=n
     |                    ^
     v                    |
[Next.js on Vercel] --Prisma--> [Neon PostgreSQL]
     ^
     |
[Admin browser] --Auth.js session--> /admin/* --> /api/v1/admin/*
```

### 2.3 Components

| Component | Responsibility | Talks to | Related PRD IDs |
|---|---|---|---|
| Kiosk UI | Menu, cart, payment, confirmation | Dexie, sync client | US-1 to US-6 |
| Dexie store | Catalog cache, outbox, local sales, settings | IndexedDB | US-1, US-4 to US-6 |
| Service worker (Serwist) | Cache app shell, offline launch | Browser cache | US-6 |
| Sync client | Push outbox, pull catalog/snapshot, backoff | Sync API | US-6 |
| Sync API | Validate kiosk key, idempotent order + movement writes | Prisma, Postgres | US-4, US-6 |
| Admin API | Dashboard, restock, inventory, prices, orders, settings | Prisma, Postgres | US-7 to US-12 |
| Auth | Admin login, session, forced change | Auth.js, users table | US-11 |
| Admin UI | Dashboard, inventory, prices, orders, settings | Admin API | US-7 to US-12 |
| Stock engine | Recipe expansion, availability, ledger sum | Shared lib, Prisma | US-4, US-5 |

### 2.4 Tech Stack Decisions

- **Option chosen:** B (modified): Next.js full-stack + PWA offline store + cloud PostgreSQL. Reason: kiosk must sell offline while owner views from anywhere.
- **Decided by:** User.
- **Budget ceiling:** ₱0/month (free tiers).

| Layer | Choice | Why | Rejected alternative (and why) | Chosen by |
|---|---|---|---|---|
| Language | TypeScript 5 (strict) | One language for UI, API, schema | JavaScript (no type safety on money) | User |
| Frontend | Next.js 15 App Router, React 19 | Shared app, server routes for API | Vite SPA + separate API (two deploys) | User |
| Styling | Tailwind CSS 3 + CSS variables | Matches existing repo, token theming | CSS modules (slower to keep consistent) | AI |
| Offline storage | IndexedDB via Dexie 4 | Works on any tablet/PC browser | SQLite local server (locks to PC) | AI |
| PWA | Serwist | Maintained Next.js service worker | next-pwa (unmaintained) | AI |
| Backend | Next.js route handlers | Same deploy, typed shared logic | Express/Fastify (extra deploy) | AI |
| Database | PostgreSQL on Neon + Prisma 6 | Free tier, serverless, typed client | MongoDB Atlas (weak relational integrity for ledger); SQLite cloud monthly cost | AI |
| Auth | Auth.js v5 encrypted JWT session cookie + Argon2id (see ADR-8) | Session cookie, simple single admin | Custom JWT (more code to get wrong) | AI |
| Charts | Recharts | Line chart, small bundle | Chart.js (heavier config) | AI |
| Hosting | Vercel + Neon free tiers | Zero cost, HTTPS, previews | Fly.io (needs server always on) | User |
| Package manager | npm | No extra tooling | pnpm (not installed everywhere) | AI |
| Testing | Vitest + Playwright | Fast unit, real-browser offline E2E | Jest (slower TS setup) | AI |
| QR image storage | PostgreSQL `bytea` in `settings` | No new service, under 100 KB | Vercel Blob (extra dependency) | AI |

**Option comparison:**

| Option | Verdict | Reason |
|---|---|---|
| A. Next.js + Postgres only | Rejected | Kiosk stops selling when offline |
| B. Next.js + PWA offline + Postgres | Chosen | Offline kiosk and remote admin in one codebase |
| B2. Windows mini-PC + SQLite | Rejected | Device lock-in, no remote admin |
| C. Next.js + Supabase | Rejected | Same internet dependency, vendor lock-in |
| E1. React Native app | Rejected | Store review, second build path, no benefit |

### 2.5 Project Structure

```
lelelemon-kiosk/
├── src/
│   ├── app/
│   │   ├── (kiosk)/kiosk/          # kiosk pages: menu, cart, pay, done
│   │   ├── (admin)/admin/          # login, dashboard, inventory, prices, orders, settings
│   │   ├── api/v1/                 # route handlers (sync, auth, admin, health)
│   │   ├── globals.css             # tokens, base styles
│   │   ├── layout.tsx
│   │   └── manifest.ts             # PWA manifest
│   ├── components/
│   │   ├── kiosk/                  # menu grid, cart, payment panels
│   │   ├── admin/                  # sidebar, cards, tables, chart
│   │   └── ui/                     # Button, Input, Dialog, Toast, Badge
│   ├── lib/
│   │   ├── db.ts                   # Prisma client singleton
│   │   ├── auth.ts                 # Auth.js config
│   │   ├── env.ts                  # validated env
│   │   ├── money.ts                # centavos helpers
│   │   ├── stock.ts               # recipe expansion, availability
│   │   ├── sync/                   # kiosk Dexie store + sync client
│   │   ├── api/                    # response helpers, guards, kiosk key check
│   │   └── logger.ts
│   ├── sw.ts                       # Serwist service worker entry
│   └── middleware.ts               # admin auth guard
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── public/
│   ├── fonts/                      # Fredoka, Inter woff2 (offline)
│   ├── icons/                      # PWA icons
│   └── qr-placeholder.txt
├── tests/
│   ├── unit/                       # money, stock, sync logic
│   ├── integration/                # API routes against test DB
│   └── e2e/                        # Playwright kiosk + admin flows
├── docs/
├── .env.example
├── BLUEPRINT.md
├── README.md
└── package.json
```

Folder purpose: `app` routes and pages; `components` shared UI; `lib` domain and infra; `prisma` schema, migrations, seed; `tests` all test levels; `public` offline assets.

### 2.6 Coding Conventions

- **Naming:** files kebab-case; React components PascalCase; functions camelCase; DB tables plural snake_case; money fields end `_centavos`.
- **Formatting / linting:** ESLint (next/core-web-vitals + typescript) + Prettier.
- **Error handling:** API returns `{ success, data, error }`; route handlers catch and map to codes; client shows the error message from `error.message`.
- **Logging:** `lib/logger.ts` JSON lines `{ level, msg, route, requestId, ms }`; never log passwords, keys, or QR bytes.
- **Config and secrets:** `lib/env.ts` parses `process.env` with Zod at startup; missing required variable throws with its name. `.env.example` documents all.
- **Git:** `main` protected; branches `feat/<phase>-<slug>`; Conventional Commits.

### 2.7 Third-Party Services and Dependencies

| Service / Library | Purpose | Required? | Cost / limits | Fallback |
|---|---|---|---|---|
| Next.js 15, React 19 | App framework | Yes | free | none |
| Tailwind CSS 3 | Styling | Yes | free | CSS modules |
| Prisma 6 | ORM + migrations | Yes | free | raw SQL |
| Dexie 4 | IndexedDB wrapper | Yes | free | raw IndexedDB |
| Serwist | Service worker | Yes | free | manual SW |
| Auth.js v5 | Admin session | Yes | free | iron-session |
| argon2 | Password hashing | Yes | free | bcrypt |
| Zod | Validation | Yes | free | manual checks |
| Recharts | Line chart | Yes | free | SVG hand-drawn |
| Vitest, Playwright | Testing | Yes dev | free | node:test |
| Neon Postgres | Cloud DB | Yes | free 0.5 GB | Supabase Postgres |
| Vercel | Hosting | Yes | free hobby | Cloudflare Pages + Neon |
| Fredoka, Inter | Fonts | Yes | OFL, bundled | system stack |

### 2.8 Architecture Decision Records

| ID | Decision | Context | Consequence |
|---|---|---|---|
| ADR-1 | Event ledger for stock, no stored balance | Offline kiosk + admin stock-in must not overwrite each other | Balance is a SUM query; needs index on ingredient_id |
| ADR-2 | Kiosk generates order UUID and all sale movements | Server must deduplicate retries | Server trusts IDs only with kiosk key; unique constraints enforce once |
| ADR-3 | Kiosk computes availability from snapshot minus local unsynced sales | Must block out-of-stock drinks offline | Slightly conservative after restock until sync |
| ADR-4 | Kiosk key shared secret header, entered once at device setup and stored in IndexedDB | Kiosk has no user login; a key baked into public JS would be readable by anyone | Key never appears in the app bundle or repo; rotate via env and re-enter on device; no per-device revocation in v1 |
| ADR-5 | GCash QR stored in Postgres bytea | Avoid extra storage service | QR served by authenticated-free `/api/v1/sync/catalog` only with kiosk key |
| ADR-6 | Server stores `created_at_client` and `synced_at` separately | Offline orders arrive late | Reports group by `created_at_client` converted to Asia/Manila |
| ADR-7 | One app, two route groups, admin guard in middleware | Two surfaces share types | Kiosk routes excluded from auth; admin routes always checked |
| ADR-8 | Auth.js v5 used only for its encrypted session cookie (`next-auth/jwt` encode/decode); no `[...nextauth]` route or Credentials provider | API-3 must return JSON 401 `INVALID_CREDENTIALS` / 429 `TOO_MANY_ATTEMPTS`, the Auth.js sign-in flow cannot, and a second login endpoint would skip the IP rate limit | API-3 verifies Argon2id, applies the lockout, and sets the cookie itself; edge middleware decrypts the cookie only; route handlers and admin pages re-check `session_version` against the DB |

---

## 3. Data Model and API Specs

### 3.1 Data Model

```
Series 1---* Product 1---* Variant 1---* Recipe *---1 Ingredient
                                  \---* OrderItem *---1 Order
Addon 1---* OrderItemAddon *---1 OrderItem
Ingredient 1---* StockMovement *---0..1 Order
User 1---* StockMovement
```

Full table definitions, SQL, constraints, indexes: see Doc 4.

#### Data Rules

- **Validation:** prices and cash `0..10000000` centavos integers; quantities `> 0`; `qty_delta` numeric(12,3); username 3 to 32 chars `[a-z0-9_.-]`; password min 8 chars.
- **Soft delete vs hard delete:** products, variants, addons use `is_active`; orders never deleted (void sets status); ingredients never deleted.
- **Migrations:** Prisma Migrate, `prisma migrate deploy` in production.
- **Seed data:** 3 series, 24 products, 48 variants, 18 ingredients, recipes generated from rule, 2 add-ons, admin from env. Repeatable upserts.
- **Backup and retention:** Neon point-in-time restore 7 days (free tier); owner exports CSV monthly.

### 3.2 API Design

- **Style:** REST, JSON.
- **Base URL:** `/api/v1`.
- **Auth:** admin routes use Auth.js session cookie; kiosk routes use header `x-kiosk-key: <KIOSK_API_KEY>`. The key is entered once on the kiosk setup screen (SCR-12), stored in IndexedDB `meta.appKey`, and is not part of the JS bundle or `NEXT_PUBLIC_*` env.
- **Content type:** `application/json`.
- **Standard response shape:** `{ "success": true, "data": {}, "error": null }`
- **Standard error shape:** `{ "success": false, "data": null, "error": { "code": "CODE", "message": "human message", "details": [] } }`
- **Status codes:** 200, 201, 204, 400, 401, 403, 404, 409, 422, 429, 500.
- **Pagination:** offset `?page=1&limit=50` for lists; orders default 50, max 200.
- **Versioning:** URL path `/v1`.
- **Rate limiting:** in-memory token bucket per IP on login (5/min) and sync (60/min). Best-effort only: buckets are per serverless instance. The DB lockout (SEC-4) is the real login control.

### 3.3 Endpoint Specifications

**API-1: Push orders (sync)**
- `POST /api/v1/sync/orders` — auth: kiosk key; stories: US-4, US-6, FR-10, FR-11.
- Request: `{ "orders": [ { "id": "uuid", "createdAtClient": "ISO", "paymentMethod": "CASH|GCASH", "totalCentavos": 9800, "cashReceivedCentavos": 10000, "changeCentavos": 200, "items": [ { "id": "uuid", "variantId": "uuid", "qty": 2, "unitPriceCentavos": 4900, "addonIds": ["uuid"], "addonPricesCentavos": [1000] } ], "movements": [ { "ingredientId": "uuid", "qtyDelta": -1, "reason": "sale" } ] } ] }`
- Success 200: `{ "accepted": ["uuid"], "duplicates": ["uuid"], "rejected": [{ "id": "uuid", "code": "UNKNOWN_REFERENCE", "message": "..." }] }`
- Errors: 400 VALIDATION_ERROR (malformed batch or payload over 1 MB), 401 INVALID_KIOSK_KEY.
- Business rules: each order runs in its own transaction, so one bad order never rejects the batch. Insert order with `ON CONFLICT (id) DO NOTHING RETURNING id`; no row → add to `duplicates`, write nothing. If new: validate every variant and ingredient id (missing → reject this order with `UNKNOWN_REFERENCE`); recompute `total = SUM(unit_price_centavos × qty) + SUM(addon price × qty)`, reject order with `TOTAL_MISMATCH` if it differs from payload total; for CASH require `cashReceivedCentavos >= total` and `changeCentavos = cashReceivedCentavos − total`, else reject `INVALID_CASH`; require GCASH has null cash fields; insert items, addons, and server-computed sale movements (recipes + addon consumption, aggregated per ingredient). Rejected orders stay in outbox with code and message.
- Clarified in Phase 5 (v1.3): the success body is the bare object above (like API-2), errors use the standard envelope. Item `unitPriceCentavos` and add-on `addonPricesCentavos` (same order as `addonIds`) are kiosk snapshots (FR-20), checked as non-negative integer centavos and used to recompute the total (tampered totals still fail `TOTAL_MISMATCH`); add-on ids must exist, a snapshot that differs from the current DB price is logged as a warning, and a Phase 4 payload without `addonPricesCentavos` falls back to server add-on prices. Product name, size and add-on name come from the server. Client `movements` are validated for known ingredient ids and otherwise ignored. A business-rule failure on an order id that already exists is answered as a duplicate, so a retried order whose drink was deactivated after its first sync still clears. Malformed single orders are rejected with `VALIDATION_ERROR` without failing the batch. Sales are recorded even when they take server stock below zero (the drink was already handed over). Constraint violations reject that order (`INVALID_ORDER`); other DB errors return 500 so the kiosk retries. Implemented in `src/lib/sync/server.ts` and `src/lib/api/kiosk-auth.ts` (key check: SHA-256 of both values, then `timingSafeEqual`).

**API-2: Pull catalog and stock snapshot**
- `GET /api/v1/sync/catalog?version=<n>` — auth: kiosk key; stories: US-1, US-5, US-10.
- Success 200: `{ "version": 42, "changed": true, "catalog": { "series": [...], "products": [...with variants...], "ingredients": [...], "recipes": [...], "addons": [...] }, "stock": { "<ingredientId>": 5000 }, "settings": { "gcashQr": "base64|null", "shopName": "Lelelemon" } }`
- If `version` equals current, `{ "version": 42, "changed": false, "stock": { "<ingredientId>": 5000 } }`. Stock is always sent because sales and restocks change it without bumping the catalog version (v1.3).
- Errors: 401 INVALID_KIOSK_KEY (missing or wrong `x-kiosk-key`; compared with `crypto.timingSafeEqual` on equal-length buffers; rate limit 60 requests/min per IP). Order as built: the key is checked first (a wrong key is 401 and never drains the bucket), then one 60/min per-IP bucket shared by API-1 and API-2 → 429 `TOO_MANY_REQUESTS` with `Retry-After: 60`.

**API-3: Login**
- `POST /api/v1/auth/login` — public; body `{ username, password }`; Auth.js credentials callback.
- Success 200 sets session cookie. Errors 400, 401 INVALID_CREDENTIALS, 429 TOO_MANY_ATTEMPTS.

**API-4: Logout** — `POST /api/v1/auth/logout` — admin session. 204.

**API-5: Dashboard**
- `GET /api/v1/admin/dashboard?range=7d|30d` — admin; stories: US-7, US-8.
- Success 200: `{ "salesTodayCentavos": n, "ordersToday": n, "avgOrderCentavos": n, "series": [{ "date": "2026-12-20", "totalCentavos": n, "orders": n }], "topDrinks": [{ "name": "Lemon Soda", "size": "M", "qty": 12 }], "restockTop": [...5], "lastSyncedAt": "ISO|null" }`.
- Business rules: exclude VOIDED; group by `(created_at_client AT TIME ZONE 'Asia/Manila')::date`; fill missing days with zero.

**API-6: Restock list**
- `GET /api/v1/admin/restock` — admin; US-8. Returns `[{ ingredientId, name, unit, stock, threshold, avgDailyUse, daysRemaining, status }]` sorted: out of stock first, then daysRemaining asc, zero velocity last.

**API-7: Inventory**
- `GET /api/v1/admin/inventory` — admin; US-9. Returns ingredients with stock and status.

**API-8: Stock in / adjust**
- `POST /api/v1/admin/inventory/movements` — admin; body `{ ingredientId, qtyDelta (number, non-zero), reason: "stock_in"|"adjustment", note? }`.
- Success 201 returns new movement + updated stock. Errors 400 VALIDATION_ERROR.

**API-9: Movement log**
- `GET /api/v1/admin/inventory/movements?reason=&page=1` — admin; US-9. Returns movements newest first with ingredient name, order no if any, user.

**API-10: Prices**
- `GET /api/v1/admin/prices` — admin; returns variants + addons.
- `PATCH /api/v1/admin/prices` — admin; body `{ variants: [{ id, priceCentavos }], addons: [{ id, priceCentavos }] }`; validates integer 0..10000000; increments catalog version.
- Success 200 `{ version }`. Errors 400 VALIDATION_ERROR.

**API-11: Settings**
- `GET /api/v1/admin/settings` — admin; returns `{ username, shopName }`.
- `PATCH /api/v1/admin/settings` — admin; body `{ shopName? }`.
- `POST /api/v1/admin/settings/qr` — admin; multipart image ≤ 200 KB (PNG/JPEG/WebP), magic-byte checked; stored in `settings.gcash_qr`; increments catalog version.
- `DELETE /api/v1/admin/settings/qr` — admin; clears QR.

**API-12: Change credentials**
- `POST /api/v1/admin/account` — admin; body `{ username, currentPassword, newPassword }`; requires current password; hashes Argon2id; clears `must_change_password`; invalidates other sessions.
- Success 200. Errors 400 VALIDATION_ERROR, 401 WRONG_PASSWORD, 409 USERNAME_TAKEN.

**API-13: Orders list**
- `GET /api/v1/admin/orders?date=&status=&page=` — admin; US-12.

**API-14: Void order**
- `POST /api/v1/admin/orders/:id/void` — admin; body `{ reason }`; one transaction: `UPDATE orders SET status='VOIDED', voided_at=now(), void_reason=$2 WHERE id=$1 AND status='PAID' RETURNING id`; 0 rows → 409 ALREADY_VOIDED (or 404 NOT_FOUND if id absent), nothing else runs; then insert exact negations of the sale movements with `reason="void"`, `user_id` from session; unique partial index on `(order_id, ingredient_id, reason)` is the backstop against a second reversal.

**Clarified in Phase 6 (v1.4), API-5 to API-14:**
- Every handler re-checks the session against the DB (`requireAdminApi` in `src/lib/auth.ts`): 401 `UNAUTHORIZED` signed out, 403 `PASSWORD_CHANGE_REQUIRED` while `must_change_password` is set, so the guard does not rely on middleware alone (SEC-8). All responses use the standard envelope.
- API-5 also returns `range`; `series` holds every day of the range (zero-filled, oldest first, ending today in Asia/Manila), and the "today" cards are its last entry. `restockTop` is the first 5 rows of API-6. Queries in `src/lib/admin/reporting.ts`; one shared `paidInRange` SQL filter (FAIL-9).
- API-6 / API-7 status: `out` at or below 0 (negative after offline shortfalls), `low` at or below `low_threshold`, else `full`. `avgDailyUse` comes from sale movements of PAID orders sold in the last 7 days.
- API-8: `qtyDelta` up to 3 decimals and at most 1,000,000 in size; unknown ingredient 404 `NOT_FOUND`. It writes one ledger row (ADR-1, no stored balance) and does not bump the catalog version, since API-2 always sends stock.
- API-9: 50 rows per page, `{ movements, page, limit, total }`.
- API-10: GET returns active series → products → variants plus active add-ons and the current `version`. PATCH rejects duplicate or unknown ids with 400 `VALIDATION_ERROR` and saves every price plus the version bump in one transaction.
- API-11: GET also returns `gcashQr` (data URL or null) for the SCR-11 preview, to the signed-in admin only. PATCH `shopName` (1 to 120 chars, trimmed) bumps the catalog version, otherwise kiosks would never receive the new name. QR upload: multipart field `file`; declared type must be PNG/JPEG/WebP and match the magic bytes (SVG always refused); upload and DELETE return `{ version, gcashQr }`.
- API-13: `?date=YYYY-MM-DD` (Manila day of `created_at_client`), `status=PAID|VOIDED`, `page`, `limit` (default 50, max 200); returns `{ orders, page, limit, total }` with items and add-ons from the stored snapshots.
- API-14: body `reason` 1 to 500 chars; a non-UUID id is 404. Success 200 `{ id, status: "VOIDED", movementsReversed }`.

**API-15: Health**
- `GET /api/v1/health` — public; 200 `{ success: true, data: { status: "ok" }, error: null }`.

### 3.4 Endpoint Summary

| ID | Method | Path | Auth | Role | Purpose |
|---|---|---|---|---|---|
| API-1 | POST | /api/v1/sync/orders | kiosk key | kiosk | Push queued orders |
| API-2 | GET | /api/v1/sync/catalog | kiosk key | kiosk | Pull catalog + stock snapshot |
| API-3 | POST | /api/v1/auth/login | public | admin | Login |
| API-4 | POST | /api/v1/auth/logout | session | admin | Logout |
| API-5 | GET | /api/v1/admin/dashboard | session | admin | Dashboard data |
| API-6 | GET | /api/v1/admin/restock | session | admin | Restock list |
| API-7 | GET | /api/v1/admin/inventory | session | admin | Stock levels |
| API-8 | POST | /api/v1/admin/inventory/movements | session | admin | Stock in / adjust |
| API-9 | GET | /api/v1/admin/inventory/movements | session | admin | Movement log |
| API-10 | GET, PATCH | /api/v1/admin/prices | session | admin | Read/edit prices |
| API-11 | GET, PATCH, POST, DELETE | /api/v1/admin/settings | session | admin | Settings and QR |
| API-12 | POST | /api/v1/admin/account | session | admin | Change username/password |
| API-13 | GET | /api/v1/admin/orders | session | admin | Order list |
| API-14 | POST | /api/v1/admin/orders/:id/void | session | admin | Void order |
| API-15 | GET | /api/v1/health | public | any | Health check |

### 3.5 External Integration Contracts

N/A: no payment, notification, or third-party data APIs in v1. GCash QR is a stored image; Neon and Vercel are infrastructure.

### 3.6 File and Media Handling

- GCash QR upload: PNG/JPEG/WebP, ≤ 200 KB, checked by MIME and magic bytes, stored as bytea, served only through API-2 to key-holding kiosk. Old image overwritten on upload.
- PWA assets: icons in `public/icons`, fonts in `public/fonts`, precached by Serwist.

---

## 4. Security and Testing

### 4.1 Authentication and Authorization

| ID | Requirement | Implementation |
|---|---|---|
| SEC-1 | Password storage | Argon2id, never plaintext |
| SEC-2 | Session handling | Auth.js JWT session cookie, HttpOnly, SameSite=Lax, Secure, 12 h expiry |
| SEC-3 | Role-based access | Single `admin` role; middleware requires session on `/admin/*` except `/admin/login`, and on all `/api/v1/admin/*` |
| SEC-4 | Account protection | 5 failed logins per username per 15 min lock; rate limit login by IP |
| SEC-13 | Kiosk auth | `x-kiosk-key` compared with timing-safe equality; missing/wrong → 401; key entered at device setup (SCR-12), kept in IndexedDB, never in the JS bundle; rate limit 60/min |

**Permission matrix:**

| Resource / Action | Public | Kiosk (key) | Admin |
|---|---|---|---|
| Kiosk catalog pull | No | Yes | Yes |
| Push orders | No | Yes | No |
| Admin pages and APIs | No | No | Yes |
| Health | Yes | Yes | Yes |

### 4.2 Application Security Controls

| ID | Threat | Mitigation |
|---|---|---|
| SEC-5 | SQL injection | Prisma parameterized queries only |
| SEC-6 | XSS | React escaping; CSP `default-src 'self'`; no `dangerouslySetInnerHTML` |
| SEC-7 | CSRF | SameSite=Lax cookies + Origin check on mutating admin routes (as built: runs after the auth check; Origin host must equal `x-forwarded-host` / `Host`; with no Origin, `Sec-Fetch-Site` must be same-origin or none; neither header present is allowed; Referer ignored; failure 403 `FORBIDDEN_ORIGIN`; logout exempt) |
| SEC-8 | Broken access control | Server-side session and key checks on every route; no client-only guards |
| SEC-9 | Sensitive exposure | HTTPS only; no secrets in logs; QR only to key holder; security headers |
| SEC-10 | Unsafe upload | QR: magic-byte check, 200 KB cap, image re-encode not required (served as image only with `X-Content-Type-Options: nosniff`) |
| SEC-11 | Brute force | Login rate limit and lockout; sync rate limit |
| SEC-12 | Dependencies | `npm audit --audit-level=high` in CI |
| SEC-14 | Default password | Seed sets `must_change_password=true` and refuses to run in production when `ADMIN_PASSWORD` is unset or equals `12345678`; middleware redirects every admin page and returns 403 `PASSWORD_CHANGE_REQUIRED` on every admin API except account update and logout until the flag clears |

### 4.3 Secrets and Configuration

- Env vars: `DATABASE_URL`, `AUTH_SECRET`, `KIOSK_API_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` (seed only), `NEXT_PUBLIC_APP_URL`.
- `.env.example` lists all with descriptions, no values.
- Separate `.env.local`, Vercel Production/Preview env.

### 4.4 Privacy and Compliance

- Collected: admin username and password hash; order totals, items, payment method, timestamps. No customer PII.
- Retention: orders and movements 3 years; no deletion API in v1.
- No cookies beyond the admin session. No analytics.
- BIR receipts out of scope; owner uses existing process.

### 4.5 Testing Strategy

| Level | What it covers | Tool | Target |
|---|---|---|---|
| Unit | money, recipe expansion, availability, restock sort, validation | Vitest | 90% on `lib/money.ts`, `lib/stock.ts` |
| Integration | all API routes against a test Postgres branch or local DB | Vitest + fetch | every endpoint in 3.4 |
| End-to-end | FLOW-1 to FLOW-6, offline queue and replay | Playwright | all P0 flows, offline test included |
| Security | auth, kiosk key, ownership, rate limits | Vitest + Playwright | all SEC items |
| Manual | kiosk on target tablet/PC, dark/light, a11y | checklist | launch criteria |

### 4.6 Test Cases

**TEST-1: Idempotent order push** — Covers US-6, API-1, FAIL-1 — push batch twice → second returns duplicate, 1 order, movements once. Integration.

**TEST-2: Recipe deduction** — Covers US-4, FR-7 — Lemon Soda M + nata: cup-m 1, base 180, strawberry 30, nata 1. Unit.

**TEST-3: Void reverses once** — Covers US-12, API-14, FAIL-7 — void order twice → second 409, movements reversed once. Integration.

**TEST-4: Availability offline** — Covers US-5, FAIL-5 — snapshot base 200 ml, unsynced sale 180 → variant M unavailable. Unit.

**TEST-5: Cash validation** — Covers US-2, FAIL-8 — cash < total disables confirm; equal passes with change 0. Unit + E2E.

**TEST-6: Forced password change** — Covers US-11, SEC-14, FAIL-3 — seeded admin login → redirected to settings; after change, dashboard opens. Integration.

**TEST-7: Kiosk key rejected** — Covers API-1, API-2, FAIL-4 — missing/wrong key → 401. Integration.

**TEST-8: Dashboard grouping and zero days** — Covers US-7 — orders around midnight Manila time land on right day; missing days zero. Unit.

**TEST-9: Restock sort** — Covers US-8 — out-of-stock first, then days remaining asc, zero sales last. Unit.

**TEST-10: Price snapshot** — Covers US-10, FR-20, FAIL-6 — price edit after order creation does not change stored item price. Integration.

**TEST-11: Offline queue E2E** — Covers US-6, FLOW-3 — Playwright offline, 5 orders, pending=5, back online, pending=0, server has 5. E2E.

**TEST-12: Storage failure** — Covers US-2 error path — simulated Dexie write error shows "Order not saved", no PAID state. Unit.

**TEST-13: Wrong password lockout** — Covers SEC-4 — 5 wrong attempts → 429 lock message. Integration.

**TEST-14: Stock in validation** — Covers API-8 — zero and wrong sign rejected; valid creates movement. Integration.

**TEST-15: PWA offline launch** — Covers US-6 — after one load, reload with network off still renders menu. E2E.

**TEST-16: Kiosk setup key** — Covers US-6, FR-21, FAIL-4 — fresh kiosk with empty `meta.appKey` shows SCR-12 instead of the menu; wrong key stays on setup with "Key not accepted"; correct key loads catalog. Built bundle contains no `KIOSK_API_KEY` value string. Integration + build check.

**TEST-17: Server total and cash recompute** — Covers US-2, FR-22, FAIL-8 — pushed order with item prices summing to 9800 but payload total 9000 → rejected `TOTAL_MISMATCH`, nothing stored; CASH with 4900 cash on 9800 → rejected `INVALID_CASH`; CASH 10000 → change stored 200. Integration.

### 4.7 Test Data and Environments

- Local Postgres via Docker or Neon dev branch; `prisma migrate reset` then seed.
- Fixtures: `tests/fixtures/catalog.ts` deterministic IDs.
- Kiosk tests use fake IndexedDB in Vitest and real browser storage in Playwright.
- External services: none to mock except time.

### 4.8 Quality Gates

- [ ] `npm run lint` passes
- [ ] `npm run typecheck` passes
- [ ] `npm test` passes (unit + integration)
- [ ] `npm run test:e2e` passes
- [ ] `npm audit --audit-level=high` clean
- [ ] No secrets in repo
- [ ] All P0 acceptance criteria verified

---

## 5. Deployment and DevOps

### 5.1 Environments

| Environment | Purpose | URL | Data |
|---|---|---|---|
| Local | Development | http://localhost:3000 | seed / fake |
| Preview | PR previews (Vercel) | auto | Neon dev branch |
| Production | Live shop | https://lelelemon-kiosk.vercel.app | real |

### 5.2 Local Setup

```bash
git clone <repo> && cd lelelemon-kiosk
npm install
cp .env.example .env.local
# fill DATABASE_URL, AUTH_SECRET, KIOSK_API_KEY, ADMIN_USERNAME, ADMIN_PASSWORD
npx prisma migrate dev
npx prisma db seed
npm run dev
```

- **Prerequisites:** Node 20+, npm, PostgreSQL URL (Neon free).
- **Common problems:** missing env → `env.ts` names the variable; Prisma SSL → add `?sslmode=require`.

### 5.3 Build and Release Process

- Build: `npm run build`; output `.next`.
- Versioning: semver tags; release notes per phase.
- Release checklist: lint, typecheck, tests, `prisma migrate deploy`, smoke tests (`/api/v1/health`, kiosk load, login).

### 5.4 CI/CD Pipeline

| Stage | Trigger | Actions | Failure behavior |
|---|---|---|---|
| Check | Every push / PR | lint, typecheck, unit, integration, build | Block merge |
| E2E | PR to main | Playwright against preview | Block merge |
| Deploy preview | PR | Vercel preview | none |
| Deploy production | Merge to main | Vercel build, `prisma migrate deploy`, smoke | Abort/rollback via Vercel instant rollback |

### 5.5 Infrastructure

- **Hosting:** Vercel (Next.js). **Database:** Neon PostgreSQL, region Singapore.
- **Domain / SSL:** Vercel-provided HTTPS.
- **Monthly cost:** ₱0 on free tiers.

### 5.6 Database Operations

- Migrations: `prisma migrate deploy` in build/deploy step; backup via Neon PITR before destructive changes (none planned in v1).
- Neon connection pooling URL in `DATABASE_URL`; Prisma singleton.

### 5.7 Monitoring and Logging

| ID | What | How | Alert when |
|---|---|---|---|
| DEP-1 | Uptime | `/api/v1/health` ping (UptimeRobot free) | down 2+ min |
| DEP-2 | Errors | Vercel function logs; logger JSON lines | errors visible on request |
| DEP-3 | Sync lag | Dashboard "last sync" banner; `synced_at - created_at` | kiosk not synced 12 h |
| DEP-4 | Data | Neon storage usage | near free limit |

### 5.8 Backup, Recovery, and Rollback

- Neon PITR 7 days; monthly CSV export of orders and movements from admin (manual in v1).
- RTO: 1 h; RPO: 5 min (Neon).
- Rollback: Vercel Instant Rollback to previous deployment; DB migrations forward-only, reversible by down migration on a branch.
- Device loss: unsynced orders on a lost device cannot be recovered; staff sync before closing.

### 5.9 Operational Runbook

- App down: check Vercel status, rollback last deploy.
- Kiosk offline: sell normally; check device wifi; pending count clears when online.
- Sync paused: check kiosk key match and server logs; rotate key in Vercel env and reinstall kiosk.
- Wrong stock: admin Inventory → adjust with note.
- Lost admin password: set `ADMIN_PASSWORD` and re-run seed with `FORCE_RESET_ADMIN=true`.

---

## 6. Implementation Plan

### 6.1 Milestones

| Milestone | Deliverable | Covers | Done when |
|---|---|---|---|
| M1 Foundation | App shell, tokens, PWA, health, tests | TRD 2.5, 2.6 | lint/test/health pass |
| M2 Database | Schema, migrations, seed | Doc 4 | reset + seed works |
| M3 Auth | Login, forced change, session | US-11, SEC-1..4 | auth tests pass |
| M4 Kiosk | Menu, cart, pay, offline store | US-1..6 | offline E2E passes |
| M5 Sync | Sync API + client | US-6, API-1, API-2 | idempotency test passes |
| M6 Admin | Dashboard, inventory, prices, orders, settings | US-7..12 | all admin tests pass |
| M7 Hardening | SEC-5..14, failure tests | TEST-1..17 | gates pass |
| M8 Release | Vercel + Neon + kiosk install | DEP-1..4 | smoke tests pass |

### 6.2 Technical Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Service worker caches stale app after deploy | Medium | Medium | Serwist skipWaiting + reload prompt; catalog version check |
| IndexedDB unavailable in private mode | Low | High | Detect on boot, show "Install/browser not supported" message |
| Clock skew on kiosk | Medium | Medium | Use client time for business day; show skew warning > 5 min vs server |
| Neon cold start | Medium | Low | Acceptable for admin; kiosk not affected |
| Recipe seed mismatch | Medium | High | Owner-facing stock audit view; recipes as data not code |

### 6.3 Definition of Done (Technical)

- [ ] Code merged and reviewed
- [ ] Tests written and passing
- [ ] SEC items verified
- [ ] `.env.example` updated
- [ ] Deployed to preview and verified
- [ ] Failure tests pass

---

# DOC 3: APP FLOW AND UI/UX DESIGN BRIEF

# PART A: APP FLOW

## 1. Flow Overview

### 1.1 Summary

Staff opens the installed PWA at the shop, taps drinks, takes payment, and the order posts locally and deducts stock. The owner logs into the admin from any device to check sales, restock, and edit prices.

### 1.2 User Types and Entry Points

| User type | How they arrive | First screen | Goal |
|---|---|---|---|
| Staff | Installed kiosk PWA icon | SCR-1 Kiosk Menu | Complete an order fast, online or offline |
| Owner | Admin URL on phone/laptop | SCR-6 Admin Login | See sales and stock, restock, edit prices |
| First-run admin | Seeded credentials | SCR-6 → SCR-11 forced | Change password before using dashboard |

### 1.3 Assumptions and Open Questions

See G.2.

---

## 2. Screen Inventory

| ID | Screen | Purpose | Access | Related PRD IDs |
|---|---|---|---|---|
| SCR-1 | Kiosk Menu | Pick drinks | Kiosk (no login) | US-1, US-5, US-6 |
| SCR-2 | Cart | Review items and pick payment | Kiosk | US-1, US-2, US-3 |
| SCR-3 | Cash Payment | Cash received and change | Kiosk | US-2 |
| SCR-4 | GCash Payment | Show QR and confirm | Kiosk | US-3 |
| SCR-5 | Order Complete | Confirm and reset | Kiosk | US-2, US-6 |
| SCR-6 | Admin Login | Authenticate owner | Public | US-11 |
| SCR-7 | Admin Dashboard | Sales and restock overview | Admin | US-7, US-8 |
| SCR-8 | Admin Inventory | Stock levels, stock-in, log | Admin | US-9 |
| SCR-9 | Admin Prices | Edit prices | Admin | US-10 |
| SCR-10 | Admin Orders | Review and void orders | Admin | US-12 |
| SCR-11 | Admin Settings | Credentials and QR | Admin | US-11 |
| SCR-12 | Kiosk Setup | Enter and test kiosk key on first run or after key rotation | Kiosk | US-6, FR-21 |

---

## 3. Site Map and Navigation Structure

### 3.1 Site Map

```
Kiosk (/kiosk)
├── Setup (SCR-12) — shown only when no key stored or key rejected
├── Menu (SCR-1)
├── Cart (SCR-2)
│   ├── Cash (SCR-3)
│   └── GCash (SCR-4)
└── Complete (SCR-5)

Admin (/admin)
├── Login (SCR-6)
├── Dashboard (SCR-7)
├── Inventory (SCR-8)
├── Prices (SCR-9)
├── Orders (SCR-10)
└── Settings (SCR-11)
```

### 3.2 Navigation Map

| Item | Label | Icon | Goes to | Visible to |
|---|---|---|---|---|
| Nav 1 | Dashboard | layout-dashboard | SCR-7 | Admin |
| Nav 2 | Inventory | packages | SCR-8 | Admin |
| Nav 3 | Prices | tag | SCR-9 | Admin |
| Nav 4 | Orders | receipt | SCR-10 | Admin |
| Nav 5 | Settings | settings | SCR-11 | Admin |

- **Primary navigation:** left sidebar on admin; no sidebar on kiosk.
- **Secondary navigation:** kiosk series tabs inside SCR-1.
- **Mobile navigation:** admin sidebar becomes a left drawer under 640 px.
- **Deep links:** admin URLs require session; logged-out user goes to SCR-6 and returns after login. Kiosk routes are public; `/admin` on the kiosk device requires login.

---

## 4. User Flows

### FLOW-1: Cash order
- **Related stories:** US-1, US-2, US-4
- **Trigger:** staff taps a drink

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Taps drink card | Size sheet opens with M/L prices | SCR-1 |
| 2 | Picks size and optional add-on | Item added to cart; cart bar updates | SCR-1 |
| 3 | Taps Checkout | Cart lines and total shown | SCR-2 |
| 4 | Taps Cash | Cash pad shown | SCR-3 |
| 5 | Enters cash ≥ total | Change computed | SCR-3 |
| 6 | Taps Complete order | Saves locally PAID, deducts stock, queues outbox | SCR-5 |
| 5a | Cash below total | Button disabled, hint "Cash is less than total" | SCR-3 |
| 6a | Local save fails | "Order not saved. Try again."; nothing queued | SCR-3 |

- **Success end:** confirmation with order number and change.
- **Failure paths:** validation, storage error, duplicate tap blocked by pending state.

```
[SCR-1] -> [SCR-2] -> [SCR-3] -> {cash >= total?} -yes-> [SCR-5]
                                    | no -> disabled + hint
```

### FLOW-2: GCash order
- **Related stories:** US-3

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Taps GCash at cart | QR shown with total | SCR-4 |
| 2 | Customer pays; staff taps Payment received | Saves locally PAID, queues | SCR-5 |
| 1a | QR not configured | "No GCash QR set. Ask the owner, or take cash." | SCR-4 |

### FLOW-3: Offline selling and sync
- **Related stories:** US-6

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Network drops | Banner "Offline — orders saved on this device"; pending count | SCR-1 |
| 2 | Staff completes orders | Each saved locally, pending count increments | SCR-5 |
| 3 | Network returns | Outbox pushes automatically; banner updates | SCR-1 |
| 4 | Server accepts all | Pending count 0; catalog and snapshot refreshed | SCR-1 |
| 3a | Server rejects order | Stays in outbox, banner "Sync paused — 1 order needs review" | SCR-1 |

### FLOW-4: Owner checks dashboard and restocks
- **Related stories:** US-7, US-8, US-9

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Opens admin | Session checked | SCR-6 or SCR-7 |
| 2 | Reviews cards, graph, restock list | Data for selected range | SCR-7 |
| 3 | Taps restock item | Inventory page, row highlighted | SCR-8 |
| 4 | Taps Stock in, enters amount, saves | Movement logged, stock updated | SCR-8 |

### FLOW-5: Owner edits prices
- **Related stories:** US-10

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Opens Prices | Current prices | SCR-9 |
| 2 | Edits values and saves | Validated, saved, catalog version incremented | SCR-9 |
| 2a | Invalid value | Inline error, save blocked | SCR-9 |

### FLOW-6: First login and credential change
- **Related stories:** US-11

| Step | User action | System response | Next screen |
|---|---|---|---|
| 1 | Logs in with seeded admin | Flag `must_change_password` detected | SCR-11?force=1 |
| 2 | Enters new username/password | Saved, flag cleared, other sessions invalidated | SCR-7 |
| 2a | Weak password or wrong current | Inline error | SCR-11 |

---

## 5. State and Edge Case Flows

| Situation | Behavior | Screen / message |
|---|---|---|
| First visit, no catalog | Menu pull attempted; if offline show message | "Menu not downloaded. Connect once to load." |
| Session expires mid-task | Redirect to login, return to the same admin page | SCR-6 with return notice |
| Network lost | Kiosk banner; admin shows retry on API failure | "Offline — orders saved on this device" |
| Server error (500) | Admin shows friendly error and Retry | "Something went wrong. Please try again." |
| 404 / 403 | Message and link to dashboard | SCR-7 link |
| Slow load | Skeletons matching layout | all pages |
| Duplicate submit | Button disabled while pending | all forms |
| Destructive action | Confirm dialog names the order and cannot be undone | Void dialog |
| Browser back/refresh | Cart persists in Dexie; kiosk returns to cart | SCR-2 |
| Storage unavailable | Blocking screen | "This browser cannot save orders offline." |
| Pending orders > 0 and tab closed | Outbox persisted; flush resumes on reopen | SCR-1 banner |

---

## 6. Screen-by-Screen Specifications

### SCR-1: Kiosk Menu
- **Purpose:** browse and add drinks.
- **Entry points:** PWA launch, "New order".
- **Exit points:** SCR-2.
- **Related:** US-1, US-5, US-6, FLOW-1, FLOW-3.

**Layout (desktop/tablet landscape):** top bar with wordmark, shop name, offline/sync pill, pending count. Series tab bar under it. 4-column grid of drink cards (3 at 1024 px). Sticky bottom cart bar with count, total, Checkout. Size/add-on bottom sheet.

**Layout (mobile/portrait):** 2-column grid, cart bar remains sticky.

**Elements:**

| ID | Element | Type | Behavior | Content |
|---|---|---|---|---|
| E1 | Series tabs | Tabs | Filter grid | All, Refreshers, Lemon Soda, Yakult Fusion |
| E2 | Drink card | Button | Opens size sheet; disabled when unavailable | Name, "from ₱49", badge "Not available" |
| E3 | Size sheet | Bottom sheet | Pick M/L, toggle nata/jelly, Add | Prices from catalog |
| E4 | Cart bar | Sticky bar | Opens cart | "2 items · ₱108 · Checkout" |
| E5 | Sync pill | Status | Shows Online / Offline / Syncing / Paused + pending | "Online" |

**Data shown:** API-2 catalog cache; local availability.

**States:**

| State | What the user sees |
|---|---|
| Loading | Skeleton cards |
| Empty | "No menu yet. Add products in admin." |
| Error | Cache missing and offline: "Menu not downloaded. Connect once to load." |
| Success | Grid |
| Disabled | Card greyed, "Not available", tap does nothing |

**Validation and messages:**

| Trigger | Message |
|---|---|
| Tap unavailable drink | "Not available right now" |
| Offline | "Offline — orders saved on this device" |
| Sync paused | "Sync paused — check connection" |

### SCR-2: Cart
- **Purpose:** review items and select payment.
- **Entry:** cart bar. **Exit:** SCR-1, SCR-3, SCR-4.
- **Elements:** item rows (name, size, add-on, qty -/+, remove), total, buttons Cash, GCash, Back to menu.
- **States:** Empty returns to SCR-1; Success; total recomputed from stored line prices.
- **Data:** local cart in Dexie.

### SCR-3: Cash Payment
- **Purpose:** enter cash and complete.
- **Elements:** total, cash input (numeric keypad, no keyboard), quick buttons 50/100/200/500/1000, change label, Complete order (primary), Cancel.
- **States:** cash below total → button disabled + hint; pending → spinner; save error → inline alert.
- **Validation:** integer pesos converted to centavos; max 10,000,000 centavos.

### SCR-4: GCash Payment
- **Purpose:** show QR and confirm.
- **Elements:** total, QR image (min 320 px, max 50% width), "Payment received", Cancel.
- **States:** missing QR message; pending; error alert.

### SCR-5: Order Complete
- **Purpose:** confirm order and reset.
- **Elements:** check icon, "Order #12 saved", total, change (cash only), method, sync status, "New order".
- **States:** Online saved; Offline saved ("Saved on device — will sync automatically"). Auto-returns to SCR-1 after 8 s.

### SCR-6: Admin Login
- **Purpose:** authenticate.
- **Elements:** logo, username, password with show/hide, Sign in, error alert.
- **States:** loading, invalid, locked ("Too many attempts. Try again in 15 minutes.").

### SCR-7: Admin Dashboard
- **Purpose:** sales health and restock priority.
- **Elements:** page title; cards Sales today, Orders today, Average order; range toggle 7d / 30d; line chart (Recharts) with empty state; Top 5 drinks list; Restock list top 5 with status bars; "Last kiosk sync" line with stale banner if > 12 h.
- **Data:** API-5.
- **States:** loading skeletons, empty ("No sales recorded yet"), error with Retry, stale banner.

### SCR-8: Admin Inventory
- **Purpose:** stock levels and corrections.
- **Elements:** search; table Ingredient, Stock, Unit, Status badge (Full/Low/Out), Threshold; actions Stock in, Adjust; movement log table (time, ingredient, change, reason, note, user) with reason filter; dialog for stock in/adjust with amount and note.
- **Data:** API-7, API-8, API-9.
- **States:** loading, empty, error, success toast "Stock updated".
- **Validation:** amount > 0 for stock in; adjustment non-zero; unit shown next to input.

### SCR-9: Admin Prices
- **Purpose:** edit menu prices.
- **Elements:** sections per series; rows Product, size M input, size L input; add-ons section; sticky Save bar showing "2 unsaved changes"; unsaved-changes guard.
- **Data:** API-10.
- **States:** validation inline; saved toast "Prices updated. Kiosk will get them on next sync."; error.

### SCR-10: Admin Orders
- **Purpose:** review and void.
- **Elements:** date picker (default today), status filter, table Order #, Time, Items, Total, Method, Status; detail dialog; Void button with reason dialog.
- **Data:** API-13, API-14.
- **States:** loading, empty, error, voided rows struck-through with badge.

### SCR-11: Admin Settings
- **Purpose:** account and QR management.
- **Elements:** forced-change banner when `must_change_password`; username field; current password; new password + confirm; Save account. GCash QR section: preview or placeholder, Upload image, Remove. Shop name.
- **Data:** API-11, API-12.
- **States:** validation errors, saved toast, upload progress.

### SCR-12: Kiosk Setup
- **Purpose:** bind this device to the server once with the kiosk key, without putting the key in the app bundle.
- **Entry points:** first launch with empty `meta.appKey`; sync 401 `INVALID_KIOSK_KEY`; kiosk settings gear (long-press wordmark, staff only) → "Change key" / "Sync now".
- **Exit points:** SCR-1 on successful key test.
- **Related:** US-6, FR-21, TEST-16.
- **Layout:** centered card on `--page`, max 420 px: wordmark, short instruction ("Enter the kiosk key given by the owner"), password-style input, "Connect" primary button, status line.
- **Elements:**

| ID | Element | Type | Behavior | Content |
|---|---|---|---|---|
| E1 | Key input | Password input | Trimmed, min 16 chars, not logged | "Kiosk key" |
| E2 | Connect button | Primary | Calls API-2 with `x-kiosk-key`; 200 stores key in `meta.appKey` and catalog, opens SCR-1 | "Connect" |
| E3 | Status line | Text | Shows result | "Key not accepted" / "Connected" |

- **States:** default; checking (button spinner); error wrong key (inline "Key not accepted"); error offline ("Connect to the internet once to set up this device"); success.
- **Rules:** key never rendered after entry, never in `localStorage`, never logged, never in source or env exposed to the client. A 401 from any later sync returns the kiosk to SCR-12 with the last key cleared so staff cannot keep selling against a rotated key without noticing (pending outbox kept).

---

---

# PART B: UI/UX DESIGN BRIEF

## 1. Design Intent

### 1.1 Product Feel

- **Warm:** lemon and lime accents on a soft off-white ground; feels like the brand.
- **Fast:** large targets, no decorative motion, immediate feedback.
- **Trustworthy:** money numbers are clear, states are labeled in text, not color alone.
- **Quiet when offline:** offline is a small pill, not a red alarm.
- **Consistent:** kiosk and admin share tokens and components.

### 1.2 Design Principles

1. Minimal first: remove anything that does not help finish the task.
2. Content over chrome: borders and surfaces stay quiet.
3. One primary action per screen: always lemon `#fedf05`.
4. Consistent patterns: same component, same behavior.
5. Fast feedback: every tap responds in under 100 ms.

### 1.3 Default Style Direction

- **Style:** minimal, flat, generous spacing, restrained color.
- **Theme:** light-first (both surfaces), dark mode supported via tokens. Palette source is light-first.
- **Palette:** owner's existing Lelelemon inventory repo (`src/app/(app)/app.css`), recorded in Section 2.0.
- **Navigation:** admin left sidebar; kiosk tab bar + sticky cart bar.
- **Inspiration:** Lelelemon inventory repo.
- **Avoid:** gradients, drop shadows everywhere, more than one accent, decorative illustrations, walls of text.

---

## 2. Color System

### 2.0 Palette Selection

- **Palette chosen:** Lelelemon repo tokens (owner-supplied).
- **Accent:** lemon `#fedf05`; lime `#8cc63f` only for stock-full bars and success.
- **Decided by:** User.
- **Contrast checked:** yes. `#1e1e1e` on `#fedf05` ≈ 12.6:1; `#1f1f1c` on `#f7f7f5` ≈ 16:1; `#6b6b64` on `#ffffff` ≈ 5.3:1; lime `#8cc63f` on white ≈ 2.2:1 so lime is fill/badge only, never text.
- **Theme order:** light-first, dark alternative.

### 2.1 Light Theme (primary)

| Token | Role | Hex | Usage |
|---|---|---|---|
| `--page` | App background | `#f7f7f5` | Page background |
| `--surface` | Cards, sidebar | `#ffffff` | Raised areas |
| `--raised` | Hover, inputs | `#f1f1ee` | Interactive surfaces |
| `--text` | Primary text | `#1f1f1c` | Body, headings |
| `--text-2` | Secondary text | `#55554f` | Supporting text |
| `--muted` | Labels | `#6b6b64` | Hints, captions |
| `--line` | Dividers | `rgba(31,31,28,0.10)` | 1px borders |
| `--field-line` | Input borders | `rgba(31,31,28,0.22)` | Fields, toggles |
| `--brand` | Primary action | `#fedf05` | Buttons, active nav |
| `--brand-hover` | Hover | `#e5c800` | Button hover |
| `--on-brand` | Text on brand | `#1e1e1e` | Button labels |
| `--option-hover` | Selected option | `#fffd95` | Picked size/add-on |
| `--wordmark` | Brand heading | `#4d7c0f` | Logo, section marks |
| `--high` / `--bar-high` | Full stock | `#3f6f12` / `#8cc63f` | Badge text / bar fill |
| `--normal` / `--bar-normal` | Low stock | `#8a5a00` / `#feb20a` | Badge text / bar fill |
| `--low` / `--bar-low` | Out of stock | `#b42318` / `#f44336` | Badge text / bar fill |

### 2.2 Dark Theme (alternative)

| Token | Value | Usage |
|---|---|---|
| `--page` | `#151514` | Page background |
| `--surface` | `#1d1d1b` | Cards, sidebar |
| `--raised` | `#292926` | Hover, inputs |
| `--text` | `#f1f1ec` | Body |
| `--text-2` | `#c3c3bb` | Secondary |
| `--muted` | `#9c9c93` | Labels |
| `--line` | `rgba(241,241,236,0.10)` | Borders |
| `--field-line` | `rgba(241,241,236,0.22)` | Input borders |
| `--control` | `#3a3b3c` | Input background |
| `--option-hover` | `#4e4f50` | Selected option |
| `--wordmark` | `#a5d65c` | Brand heading |
| `--high` | `#a5d65c` | Full stock text |
| `--normal` | `#f0c04a` | Low stock text |
| `--low` | `#ff8f84` | Out of stock text |

`--brand` stays `#fedf05`, `--on-brand` stays `#1e1e1e` in both themes.

### 2.3 Color Rules

- Text contrast ≥ 4.5:1; UI borders ≥ 3:1.
- Never use color alone for state; pair with a label ("Low", "Out of stock").
- `--brand` only for the primary action and active/selected state.
- Kiosk offline pill uses neutral `--raised` with text, not danger red.

---

## 3. Typography

| Style | Font | Size (desktop / kiosk) | Weight | Line height | Use |
|---|---|---|---|---|---|
| H1 | Fredoka | 30 / 28 px | 600 | 1.2 | Page title |
| H2 | Fredoka | 22 / 22 px | 600 | 1.3 | Section title |
| H3 | Inter | 16 / 16 px | 600 | 1.4 | Card title |
| Body | Inter | 14 / 16 px | 400 | 1.5 | Main text |
| Small | Inter | 12 / 13 px | 400 | 1.5 | Labels, captions |
| Price | Inter | 16 / 20 px | 700 | 1.2 | Prices, totals, tabular-nums |
| Mono | ui-monospace | 13 px | 400 | 1.5 | Order IDs |

- **Font choice:** Fredoka (600, 700) + Inter (400 to 700), bundled locally in `public/fonts`, `font-display: swap`.
- **Max line length:** 65 to 75 characters.
- **Minimum tap-target text on kiosk:** 16 px.

---

## 4. Spacing, Layout, and Grid

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64 px.
- **Border radius:** 8 px controls and cards, 12 px modals/sheets, full pills.
- **Borders over shadows:** 1 px `--line`; shadows only on sheets and dialogs.
- **Content max width:** 1280 px admin; kiosk fills the screen.
- **Grid:** kiosk 4 columns ≥ 1280, 3 at 1024, 2 under 768. Admin 12 columns with 240 px sidebar.
- **Breakpoints:**

| Name | Width | Layout |
|---|---|---|
| Mobile | under 640px | Admin single column, drawer sidebar |
| Tablet | 640 to 1023px | Kiosk 2 cols; admin icon sidebar or drawer |
| Desktop | 1024px and up | Full sidebar, multi-column |

- **Kiosk touch targets:** minimum 56 × 56 px; keypad keys 64 px tall.

---

## 5. Theming and Dark Mode

- Light is default; dark follows OS on first visit, then remembers choice in `localStorage`.
- Toggle in admin sidebar footer; kiosk inherits theme setting.
- All colors from CSS variables; no hard-coded hex in components.
- Inline theme script in `<head>` prevents flash.

---

## 6. Components

### CMP-1: Buttons
- Variants: primary (brand fill, on-brand text), secondary (border), ghost, destructive (red outline).
- Sizes: 40 px default, 48 px large, 56 px kiosk. States: default, hover (`--raised`), focus ring 2 px `--text`, active, loading (spinner, label kept, disabled), disabled (opacity .6).
- One primary per view; label is a verb.

### CMP-2: Inputs and Forms
- Label above, hint below, error replaces hint in `--low`.
- Numeric money input in pesos with centavo-safe parsing on submit; kiosk cash uses keypad.
- Validate on blur and submit.

### CMP-3: Sidebar Navigation
- Desktop 240 px fixed, `--surface`, 1 px right border. Active item: brand background, on-brand text. Hover: `--raised`. Footer: theme toggle, logout.

### CMP-4: Cards and Lists
- `--surface`, 1 px border, 16 to 24 px padding, radius 8 px.
- List rows hover `--raised`, primary + muted secondary, actions right.

### CMP-5: Tables
- Sticky header, row hover, paginated 50 rows. Mobile: horizontal scroll inside container.

### CMP-6: Sheets and Dialogs
- Kiosk bottom sheet for size/add-on; centered dialog admin. Close with X, Escape, overlay click (not on destructive confirm). Focus trap and restore.

### CMP-7: Toasts and Alerts
- Bottom-right toast 4 s; inline alerts for errors. Kiosk inline banner for offline.

### CMP-8: Empty, Loading, Error States
- Empty: one sentence + action. Loading: skeletons. Error: what happened + Retry.

### CMP-9: Other Components
- Status badge (Full/Low/Out with text + color bar), kiosk drink card, cart bar, cash keypad, sync pill, stock status bar, line chart, QR preview, range toggle.

---

## 7. Icons, Imagery, and Motion

- **Icons:** Lucide React, 20 px, 1.5 px stroke, paired with labels in nav.
- **Imagery:** no product photos in v1; text cards. GCash QR uploaded by owner.
- **Motion:** 150 ms ease-out on hover, press, sheet open; none on kiosk grid; respect `prefers-reduced-motion`.

---

## 8. Sidebar Navigation Specification

### 8.1 Desktop (1024px and up)
- Width 240 px, fixed left, full height, `--surface`, 1 px right border `--line`.
- Structure: wordmark "Lelelemon" in Fredoka `--wordmark`; 5 nav items; spacer; footer theme toggle and "Sign out".
- Active: brand background, on-brand text. Hover: `--raised`.

### 8.2 Tablet (640 to 1023px)
- Collapsed 64 px icon rail, expands as overlay on tap.

### 8.3 Mobile (under 640px)
- Hidden; hamburger in top bar opens 80% width drawer with overlay; closes on overlay tap, link tap, Escape.

### 8.4 Behavior Rules
- 5 primary items (within max 7).
- `aria-current="page"` on active item.
- Keyboard: Tab through, Enter opens, Escape closes drawer.

---

## 9. Responsive Behavior

| Element | Desktop | Tablet | Mobile |
|---|---|---|---|
| Kiosk grid | 4 cols | 3 cols | 2 cols |
| Admin sidebar | Full | Icon rail | Drawer |
| Page padding | 32px | 24px | 16px |
| Tables | Full | Full | Horizontal scroll |
| Dialogs | Centered | Centered | Bottom sheet |
| Primary action | In header | In header | Full-width |

- Test widths: 360, 390, 768, 1024, 1440, plus 1280×800 kiosk landscape.
- Touch targets ≥ 44 px admin, ≥ 56 px kiosk.
- No horizontal page scrolling.

---

## 10. Accessibility

Target WCAG 2.1 AA. Checklist in Doc 3 template applies in full: contrast in both themes, keyboard reach, visible focus, semantic landmarks, labeled fields with announced errors, alt text, modal focus trap, reduced motion, 200% zoom.

---

## 11. Content and Copy Guidelines

- Voice: plain, short, friendly. Buttons verb-first. Errors say what happened and how to fix. Sentence case.

| Location | Copy |
|---|---|
| Kiosk empty cart | "Tap a drink to start." |
| Unavailable drink | "Not available" |
| Offline pill | "Offline — orders saved on this device" |
| Sync paused | "Sync paused — 1 order needs review" |
| GCash missing QR | "No GCash QR set. Ask the owner, or take cash." |
| Cash below total | "Cash is less than total" |
| Order saved offline | "Saved on device — will sync automatically" |
| Order save failed | "Order not saved. Try again." |
| Admin empty dashboard | "No sales recorded yet. Sales appear after the kiosk syncs." |
| Price saved | "Prices updated. Kiosk will get them on next sync." |
| Stock saved | "Stock updated" |
| Forced password banner | "Set a new username and password before using the dashboard." |
| Void confirm | "Void order #12? Stock will be returned and sales totals will exclude it. This cannot be undone." |
| Generic error | "Something went wrong. Please try again." |

---

## 12. Design Deliverables and Handoff

- **Design tokens:** CSS variables in `globals.css` (Section 2).
- **Component list:** CMP-1 to CMP-9 built once in `src/components/ui`.
- **Screens to design first:** SCR-1, SCR-2, SCR-3 (core flow), SCR-7 (dashboard), SCR-8 (inventory).
- **Review checklist before done:** matches spec, all states, widths, both themes, accessibility, tokens only.

---

# DOC 4: BACKEND SCHEMA

## 1. Overview

### 1.1 Summary

The database stores the menu (series, products, variants, add-ons, recipes), ingredients, orders with items and add-ons, and an append-only stock ledger. Stock is always `SUM(qty_delta)` over `stock_movements`, never a stored balance. One admin account lives in `users`.

### 1.2 Schema Goals

| ID | Goal | Source | Target |
|---|---|---|---|
| SG-1 | Data integrity at DB level | NFR-3 | All money, quantity, and uniqueness rules enforced by constraints |
| SG-2 | Query performance | NFR-1, NFR-5 | Dashboard and stock sum under 50 ms at 500 orders/day |
| SG-3 | Safe evolution | NFR-9 | Every change a Prisma migration, reversible |
| SG-4 | Idempotent sync | OBJ-5 | Unique order id and unique movement (order, ingredient, reason) |

### 1.3 Assumptions and Open Questions

See G.2.

### 1.4 Expected Data Volume

| Entity | Rows at launch | Rows after 1 year | Growth driver |
|---|---|---|---|
| users | 1 | 1 | fixed |
| series | 3 | 3 | fixed |
| products | 24 | 30 | menu edits |
| product_variants | 48 | 60 | menu edits |
| ingredients | 18 | 20 | menu edits |
| recipes | 162 | ~200 | menu edits |
| addons | 2 | 4 | menu edits |
| orders | 0 | ~90,000 | 250 orders/day × 360 |
| order_items | 0 | ~180,000 | 2 items per order |
| order_item_addons | 0 | ~50,000 | add-on rate 30% |
| stock_movements | 0 | ~550,000 | ~6 movements per order + stock-ins (opening stock entered as stock-in by the owner) |
| settings | 1 | 1 | fixed |

---

## 2. Conventions

- **Table names:** plural snake_case.
- **Column names:** singular snake_case.
- **Primary keys:** `UUID` generated by `gen_random_uuid()` for entities; order `id` is UUID generated by the kiosk. Human-readable `order_no` is a `BIGSERIAL`.
- **Foreign keys:** `<singular>_id`.
- **Timestamps:** `TIMESTAMPTZ` UTC; `created_at` and `updated_at` on every table.
- **Soft delete:** none; `is_active` on catalog tables; orders kept forever with status.
- **Money:** `INTEGER` centavos, CHECK ≥ 0. Never float.
- **Booleans:** `is_` prefix.
- **Enums:** `VARCHAR` + `CHECK` (simpler to extend with migrations than Postgres enums).
- **Text lengths:** names 120, notes 500, reason 500, slug 80.
- **Constraints/indexes:** `pk_`, `fk_`, `uq_`, `ck_`, `idx_` prefixes.
- **Case sensitivity:** `username` stored lowercase, unique index on `lower(username)`.
- **Decimals:** recipe and movement quantities `NUMERIC(12,3)`.

---

## 3. Entity Relationship Overview

### 3.1 Diagram

```mermaid
erDiagram
    SERIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCT_VARIANTS ||--o{ RECIPES : consumes
    INGREDIENTS ||--o{ RECIPES : used_in
    INGREDIENTS ||--o{ STOCK_MOVEMENTS : tracks
    INGREDIENTS ||--o{ ADDONS : consumes
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : sold_as
    ORDER_ITEMS ||--o{ ORDER_ITEM_ADDONS : has
    ADDONS ||--o{ ORDER_ITEM_ADDONS : chosen_as
    ORDERS ||--o{ STOCK_MOVEMENTS : causes
    USERS ||--o{ STOCK_MOVEMENTS : records
```

### 3.2 Relationship Summary

| Parent | Child | Type | On delete | Notes |
|---|---|---|---|---|
| series | products | 1 to many | RESTRICT | |
| products | product_variants | 1 to many | CASCADE | matches TBL-4 SQL and FK summary |
| product_variants | recipes | 1 to many | CASCADE | |
| ingredients | recipes | 1 to many | RESTRICT | |
| ingredients | stock_movements | 1 to many | RESTRICT | ledger never breaks |
| ingredients | addons | 1 to many | RESTRICT | |
| orders | order_items | 1 to many | RESTRICT | orders never deleted |
| product_variants | order_items | 1 to many | RESTRICT | |
| order_items | order_item_addons | 1 to many | CASCADE | |
| addons | order_item_addons | 1 to many | RESTRICT | |
| orders | stock_movements | 1 to many | RESTRICT | nullable for stock-in |
| users | stock_movements | 1 to many | RESTRICT | nullable for kiosk sale |

---

## 4. Table Definitions

### TBL-1: users
- **Purpose:** admin account.
- **Related:** US-11, SEC-1.
- **Delete behavior:** never deleted.
- **Rows:** 1.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| username | VARCHAR(32) | NO | | UNIQUE lower, CHECK `^[a-z0-9_.-]{3,32}$` | login name, lowercase |
| password_hash | VARCHAR(255) | NO | | | Argon2id hash |
| must_change_password | BOOLEAN | NO | true | | forced change flag |
| failed_attempts | INTEGER | NO | 0 | CHECK >= 0 | login lockout counter |
| locked_until | TIMESTAMPTZ | YES | | | lockout end |
| session_version | INTEGER | NO | 1 | | bumped on credential change; session tokens carry it and older tokens are rejected (MIG-6) |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username             VARCHAR(32) NOT NULL,
  password_hash        VARCHAR(255) NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  session_version      INTEGER NOT NULL DEFAULT 1, -- added by MIG-6
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_users_username CHECK (username ~ '^[a-z0-9_.-]{3,32}$'),
  CONSTRAINT ck_users_failed CHECK (failed_attempts >= 0)
);
CREATE UNIQUE INDEX uq_users_username ON users (lower(username));
```

- **Enforced here:** username format and uniqueness, non-negative counters.
- **Enforced in app:** password hashing, lockout timing, session invalidation.

### TBL-2: series
- **Purpose:** menu groups (Refreshers, Lemon Soda, Yakult Fusion).
- **Related:** US-1, FR-1.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| name | VARCHAR(120) | NO | | UNIQUE | display name |
| slug | VARCHAR(80) | NO | | UNIQUE | stable key |
| sort_order | INTEGER | NO | 0 | | display order |
| is_active | BOOLEAN | NO | true | | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE series (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(120) NOT NULL UNIQUE,
  slug       VARCHAR(80)  NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### TBL-3: products
- **Purpose:** drinks.
- **Related:** US-1, FR-1.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| series_id | UUID | NO | | FK series RESTRICT | |
| name | VARCHAR(120) | NO | | | drink name |
| slug | VARCHAR(80) | NO | | UNIQUE | |
| sort_order | INTEGER | NO | 0 | | |
| is_active | BOOLEAN | NO | true | | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE products (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id  UUID NOT NULL REFERENCES series(id) ON DELETE RESTRICT,
  name       VARCHAR(120) NOT NULL,
  slug       VARCHAR(80)  NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_products_series_id ON products (series_id);
```

### TBL-4: product_variants
- **Purpose:** one size of one drink with its price.
- **Related:** US-1, US-10, FR-1, FR-15.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| product_id | UUID | NO | | FK products CASCADE | |
| size | VARCHAR(8) | NO | | CHECK in ('M','L') | |
| price_centavos | INTEGER | NO | 4900 | CHECK 0..10000000 | |
| is_active | BOOLEAN | NO | true | | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE product_variants (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id     UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size           VARCHAR(8) NOT NULL,
  price_centavos INTEGER NOT NULL DEFAULT 4900,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_variants_size CHECK (size IN ('M','L')),
  CONSTRAINT ck_variants_price CHECK (price_centavos BETWEEN 0 AND 10000000),
  CONSTRAINT uq_variants_product_size UNIQUE (product_id, size)
);
CREATE INDEX idx_variants_product_id ON product_variants (product_id);
```

### TBL-5: ingredients
- **Purpose:** tracked stock items.
- **Related:** US-4, US-5, US-8, US-9.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| name | VARCHAR(120) | NO | | UNIQUE | e.g. "Cup Medium" |
| slug | VARCHAR(80) | NO | | UNIQUE | e.g. cup-m |
| unit | VARCHAR(16) | NO | | CHECK in ('pc','ml','bottle','serving') | |
| low_threshold | NUMERIC(12,3) | NO | 10 | CHECK >= 0 | reorder point |
| sort_order | INTEGER | NO | 0 | | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE ingredients (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          VARCHAR(120) NOT NULL UNIQUE,
  slug          VARCHAR(80)  NOT NULL UNIQUE,
  unit          VARCHAR(16)  NOT NULL,
  low_threshold NUMERIC(12,3) NOT NULL DEFAULT 10,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_ingredients_unit CHECK (unit IN ('pc','ml','bottle','serving')),
  CONSTRAINT ck_ingredients_threshold CHECK (low_threshold >= 0)
);
```

### TBL-6: recipes
- **Purpose:** ingredients one variant consumes.
- **Related:** US-4, FR-7.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| variant_id | UUID | NO | | FK product_variants CASCADE | |
| ingredient_id | UUID | NO | | FK ingredients RESTRICT | |
| qty | NUMERIC(12,3) | NO | | CHECK > 0 | amount consumed |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE recipes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id    UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  qty           NUMERIC(12,3) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_recipes_qty CHECK (qty > 0),
  CONSTRAINT uq_recipes_variant_ingredient UNIQUE (variant_id, ingredient_id)
);
CREATE INDEX idx_recipes_ingredient_id ON recipes (ingredient_id);
```

### TBL-7: addons
- **Purpose:** nata de coco and fruit jelly.
- **Related:** US-1, FR-2, US-10.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| name | VARCHAR(120) | NO | | UNIQUE | |
| slug | VARCHAR(80) | NO | | UNIQUE | |
| price_centavos | INTEGER | NO | 1000 | CHECK 0..10000000 | |
| ingredient_id | UUID | NO | | FK ingredients RESTRICT | serving consumed |
| qty_per_addon | NUMERIC(12,3) | NO | 1 | CHECK > 0 | |
| is_active | BOOLEAN | NO | true | | |
| sort_order | INTEGER | NO | 0 | | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE addons (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           VARCHAR(120) NOT NULL UNIQUE,
  slug           VARCHAR(80)  NOT NULL UNIQUE,
  price_centavos INTEGER NOT NULL DEFAULT 1000,
  ingredient_id  UUID NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  qty_per_addon  NUMERIC(12,3) NOT NULL DEFAULT 1,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_addons_price CHECK (price_centavos BETWEEN 0 AND 10000000),
  CONSTRAINT ck_addons_qty CHECK (qty_per_addon > 0)
);
CREATE INDEX idx_addons_ingredient_id ON addons (ingredient_id);
```

### TBL-8: orders
- **Purpose:** one completed sale.
- **Related:** US-2, US-3, US-4, US-6, US-7, US-12.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | (kiosk) | PK | kiosk-generated idempotency key |
| order_no | BIGSERIAL | NO | | UNIQUE | human number assigned by the server on insert; kiosk never sends it |
| status | VARCHAR(16) | NO | 'PAID' | CHECK in ('PAID','VOIDED') | |
| payment_method | VARCHAR(16) | NO | | CHECK in ('CASH','GCASH') | |
| total_centavos | INTEGER | NO | | CHECK >= 0 | |
| cash_received_centavos | INTEGER | YES | | CHECK >= 0 | required for CASH |
| change_centavos | INTEGER | YES | | CHECK >= 0 | |
| created_at_client | TIMESTAMPTZ | NO | | | kiosk time of sale |
| synced_at | TIMESTAMPTZ | NO | now() | | server receive time |
| voided_at | TIMESTAMPTZ | YES | | | |
| void_reason | VARCHAR(500) | YES | | | |
| device_id | VARCHAR(64) | NO | 'kiosk-1' | | future multi-kiosk |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE orders (
  id                      UUID PRIMARY KEY,
  order_no                BIGSERIAL NOT NULL UNIQUE,
  status                  VARCHAR(16) NOT NULL DEFAULT 'PAID',
  payment_method          VARCHAR(16) NOT NULL,
  total_centavos          INTEGER NOT NULL,
  cash_received_centavos INTEGER,
  change_centavos         INTEGER,
  created_at_client       TIMESTAMPTZ NOT NULL,
  synced_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at               TIMESTAMPTZ,
  void_reason             VARCHAR(500),
  device_id               VARCHAR(64) NOT NULL DEFAULT 'kiosk-1',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_orders_status CHECK (status IN ('PAID','VOIDED')),
  CONSTRAINT ck_orders_method CHECK (payment_method IN ('CASH','GCASH')),
  CONSTRAINT ck_orders_total CHECK (total_centavos BETWEEN 0 AND 10000000),
  CONSTRAINT ck_orders_cash CHECK (
    (payment_method = 'GCASH' AND cash_received_centavos IS NULL) OR
    (payment_method = 'CASH' AND cash_received_centavos IS NOT NULL AND cash_received_centavos >= total_centavos)
  ),
  CONSTRAINT ck_orders_change CHECK (change_centavos IS NULL OR change_centavos >= 0),
  CONSTRAINT ck_orders_void CHECK (
    (status = 'PAID' AND voided_at IS NULL) OR
    (status = 'VOIDED' AND voided_at IS NOT NULL AND void_reason IS NOT NULL)
  )
);
CREATE INDEX idx_orders_created_client ON orders (created_at_client);
CREATE INDEX idx_orders_status_created ON orders (status, created_at_client);
```

- **Enforced here:** status values, payment method, cash ≥ total for CASH, void consistency.
- **Enforced in app:** total equals sum of items plus add-ons; change = cash − total; order_no is server-assigned, so a kiosk data reset cannot collide.

### TBL-9: order_items
- **Purpose:** a drink line in an order with price snapshot.
- **Related:** US-1, US-4, FR-20.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | (kiosk) | PK | line id |
| order_id | UUID | NO | | FK orders RESTRICT | |
| variant_id | UUID | NO | | FK product_variants RESTRICT | |
| product_name | VARCHAR(120) | NO | | | snapshot |
| size | VARCHAR(8) | NO | | | snapshot |
| unit_price_centavos | INTEGER | NO | | CHECK >= 0 | snapshot at sale time |
| qty | INTEGER | NO | | CHECK 1..100 | |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE order_items (
  id                  UUID PRIMARY KEY,
  order_id            UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  variant_id          UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  product_name        VARCHAR(120) NOT NULL,
  size                VARCHAR(8) NOT NULL,
  unit_price_centavos INTEGER NOT NULL,
  qty                 INTEGER NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_order_items_price CHECK (unit_price_centavos BETWEEN 0 AND 10000000),
  CONSTRAINT ck_order_items_qty CHECK (qty BETWEEN 1 AND 100)
);
CREATE INDEX idx_order_items_order_id ON order_items (order_id);
CREATE INDEX idx_order_items_variant_id ON order_items (variant_id);
```

### TBL-10: order_item_addons
- **Purpose:** add-on chosen for a line with price snapshot.
- **Related:** US-1, FR-2.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| order_item_id | UUID | NO | | FK order_items CASCADE | |
| addon_id | UUID | NO | | FK addons RESTRICT | |
| addon_name | VARCHAR(120) | NO | | | snapshot |
| price_centavos | INTEGER | NO | | CHECK >= 0 | snapshot |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE order_item_addons (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  addon_id      UUID NOT NULL REFERENCES addons(id) ON DELETE RESTRICT,
  addon_name    VARCHAR(120) NOT NULL,
  price_centavos INTEGER NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_oia_price CHECK (price_centavos BETWEEN 0 AND 10000000),
  CONSTRAINT uq_oia_item_addon UNIQUE (order_item_id, addon_id)
);
CREATE INDEX idx_oia_addon_id ON order_item_addons (addon_id);
```

### TBL-11: stock_movements
- **Purpose:** append-only ledger; stock is the sum per ingredient.
- **Related:** US-4, US-8, US-9, US-12.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | UUID | NO | gen_random_uuid() | PK | |
| ingredient_id | UUID | NO | | FK ingredients RESTRICT | |
| qty_delta | NUMERIC(12,3) | NO | | CHECK <> 0 | negative for sales, positive for stock-in |
| reason | VARCHAR(16) | NO | | CHECK in ('sale','stock_in','adjustment','void') | |
| order_id | UUID | YES | | FK orders RESTRICT | required for sale/void |
| note | VARCHAR(500) | YES | | | |
| user_id | UUID | YES | | FK users RESTRICT | required for stock_in/adjustment |
| created_at | TIMESTAMPTZ | NO | now() | | business time |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE stock_movements (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  qty_delta     NUMERIC(12,3) NOT NULL,
  reason        VARCHAR(16) NOT NULL,
  order_id      UUID REFERENCES orders(id) ON DELETE RESTRICT,
  note          VARCHAR(500),
  user_id       UUID REFERENCES users(id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_movements_delta CHECK (qty_delta <> 0),
  CONSTRAINT ck_movements_reason CHECK (reason IN ('sale','stock_in','adjustment','void')),
  CONSTRAINT ck_movements_order CHECK (
    (reason IN ('sale','void') AND order_id IS NOT NULL) OR
    (reason IN ('stock_in','adjustment') AND order_id IS NULL)
  ),
  CONSTRAINT ck_movements_user CHECK (
    reason IN ('sale','void') OR user_id IS NOT NULL
  )
);
CREATE UNIQUE INDEX uq_movements_order_ingredient_reason
  ON stock_movements (order_id, ingredient_id, reason)
  WHERE order_id IS NOT NULL;
CREATE INDEX idx_movements_ingredient_id ON stock_movements (ingredient_id);
CREATE INDEX idx_movements_order_id ON stock_movements (order_id);
CREATE INDEX idx_movements_created_at ON stock_movements (created_at DESC);
CREATE INDEX idx_movements_user_id ON stock_movements (user_id);
```

- **Enforced here:** non-zero quantity, reason set, order required for sale/void, user required for manual changes, at most one movement per ingredient per order per reason (idempotency and single reversal).
- **Enforced in app:** sale totals computed from recipes; void inserts exact negation of the sale movements.
- **Migration note:** `fk_movements_user_id` is added in MIG-4, because `users` is created there.

### TBL-12: settings
- **Purpose:** singleton settings: shop name, GCash QR, catalog version.
- **Related:** US-3, US-11.

| Column | Type | Null | Default | Constraints | Description |
|---|---|---|---|---|---|
| id | INTEGER | NO | 1 | PK CHECK id = 1 | singleton |
| shop_name | VARCHAR(120) | NO | 'Lelelemon' | | |
| gcash_qr | BYTEA | YES | | | PNG/JPEG/WebP ≤ 200 KB |
| gcash_qr_mime | VARCHAR(32) | YES | | | |
| catalog_version | INTEGER | NO | 1 | CHECK > 0 | increments on price, QR or shop name change (v1.4) |
| created_at | TIMESTAMPTZ | NO | now() | | |
| updated_at | TIMESTAMPTZ | NO | now() | | |

**SQL:**

```sql
CREATE TABLE settings (
  id              INTEGER PRIMARY KEY DEFAULT 1,
  shop_name       VARCHAR(120) NOT NULL DEFAULT 'Lelelemon',
  gcash_qr        BYTEA,
  gcash_qr_mime   VARCHAR(32),
  catalog_version INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_settings_singleton CHECK (id = 1),
  CONSTRAINT ck_settings_version CHECK (catalog_version > 0),
  CONSTRAINT ck_settings_qr_size CHECK (gcash_qr IS NULL OR octet_length(gcash_qr) <= 204800)
);
```

---

## 5. Constraints and Integrity Rules

| ID | Table | Rule | Mechanism |
|---|---|---|---|
| CON-1 | users | Username unique regardless of case | Unique index on lower(username) |
| CON-2 | product_variants | One variant per product per size | UNIQUE (product_id, size) |
| CON-3 | product_variants, addons, orders | Money within 0..10,000,000 centavos | CHECK |
| CON-4 | recipes | Qty positive, one row per variant+ingredient | CHECK + UNIQUE |
| CON-5 | orders | Cash orders have cash ≥ total; GCash has no cash | CHECK |
| CON-6 | orders | VOIDED requires time and reason; PAID has neither | CHECK |
| CON-7 | order_items | Qty 1..100 | CHECK |
| CON-8 | stock_movements | One sale row and one void row per order+ingredient | Partial UNIQUE index |
| CON-9 | stock_movements | Reason valid; order/user required per reason | CHECK |
| CON-10 | settings | Singleton row; QR ≤ 200 KB | CHECK |
| CON-11 | order_item_addons | Same add-on once per item | UNIQUE |
| CON-12 | orders | Order number unique | UNIQUE |

**Foreign key summary:**

| Constraint | Child column | Parent | On delete | On update |
|---|---|---|---|---|
| fk_products_series_id | products.series_id | series.id | RESTRICT | CASCADE |
| fk_variants_product_id | product_variants.product_id | products.id | CASCADE | CASCADE |
| fk_recipes_variant_id | recipes.variant_id | product_variants.id | CASCADE | CASCADE |
| fk_recipes_ingredient_id | recipes.ingredient_id | ingredients.id | RESTRICT | CASCADE |
| fk_addons_ingredient_id | addons.ingredient_id | ingredients.id | RESTRICT | CASCADE |
| fk_order_items_order_id | order_items.order_id | orders.id | RESTRICT | CASCADE |
| fk_order_items_variant_id | order_items.variant_id | product_variants.id | RESTRICT | CASCADE |
| fk_oia_order_item_id | order_item_addons.order_item_id | order_items.id | CASCADE | CASCADE |
| fk_oia_addon_id | order_item_addons.addon_id | addons.id | RESTRICT | CASCADE |
| fk_movements_ingredient_id | stock_movements.ingredient_id | ingredients.id | RESTRICT | CASCADE |
| fk_movements_order_id | stock_movements.order_id | orders.id | RESTRICT | CASCADE |
| fk_movements_user_id | stock_movements.user_id | users.id | RESTRICT | CASCADE |

---

## 6. Enums and Lookup Values

| ID | Name | Values | Used by | Storage |
|---|---|---|---|---|
| ENUM-1 | size | M, L | product_variants.size, order_items.size | VARCHAR + CHECK |
| ENUM-2 | unit | pc, ml, bottle, serving | ingredients.unit | VARCHAR + CHECK |
| ENUM-3 | order_status | PAID, VOIDED | orders.status | VARCHAR + CHECK |
| ENUM-4 | payment_method | CASH, GCASH | orders.payment_method | VARCHAR + CHECK |
| ENUM-5 | movement_reason | sale, stock_in, adjustment, void | stock_movements.reason | VARCHAR + CHECK |

Adding a value later: new Prisma migration dropping and re-adding the CHECK constraint with the extra value; application code handles the new value in the same release.

---

## 7. Indexes

| ID | Table | Index | Columns | Type | Unique | Supports |
|---|---|---|---|---|---|---|
| IDX-1 | users | uq_users_username | lower(username) | B-tree | Yes | API-3 login |
| IDX-2 | products | idx_products_series_id | series_id | B-tree | No | API-2 catalog, menu by series |
| IDX-3 | product_variants | idx_variants_product_id | product_id | B-tree | No | API-2 catalog |
| IDX-4 | recipes | idx_recipes_ingredient_id | ingredient_id | B-tree | No | Restock, availability |
| IDX-5 | addons | idx_addons_ingredient_id | ingredient_id | B-tree | No | Availability |
| IDX-6 | orders | idx_orders_created_client | created_at_client | B-tree | No | API-5 dashboard range |
| IDX-7 | orders | idx_orders_status_created | status, created_at_client | B-tree | No | Dashboard excluding VOIDED |
| IDX-8 | order_items | idx_order_items_order_id | order_id | B-tree | No | Order detail |
| IDX-9 | order_items | idx_order_items_variant_id | variant_id | B-tree | No | Top drinks |
| IDX-10 | order_item_addons | idx_oia_addon_id | addon_id | B-tree | No | Add-on sales |
| IDX-11 | stock_movements | uq_movements_order_ingredient_reason | order_id, ingredient_id, reason (partial) | B-tree | Yes | Idempotency, void once |
| IDX-12 | stock_movements | idx_movements_ingredient_id | ingredient_id | B-tree | No | Stock sum |
| IDX-13 | stock_movements | idx_movements_order_id | order_id | B-tree | No | Void reversal |
| IDX-14 | stock_movements | idx_movements_created_at | created_at DESC | B-tree | No | API-9 log, velocity |
| IDX-15 | stock_movements | idx_movements_user_id | user_id | B-tree | No | FK coverage |

**Full-text / search:** N/A: inventory search filters client-side over ≤ 50 ingredients.

---

## 8. Access Control and Row Security

Application-level checks only; no row-level security (single admin, single kiosk role).

| ID | Table | Operation | Who | Condition |
|---|---|---|---|---|
| POL-1 | all | SELECT, INSERT, UPDATE | Admin | Valid Auth.js session |
| POL-2 | catalog, stock snapshot | SELECT | Kiosk | Valid `x-kiosk-key` |
| POL-3 | orders, order_items, order_item_addons, stock_movements | INSERT | Kiosk | Valid key, only sale orders/movements |
| POL-4 | users | SELECT, UPDATE | Admin | Own row only |
| POL-5 | settings | UPDATE | Admin | QR and shop name only |
| POL-6 | orders | UPDATE status | Admin | Void only, via API-14 |

- **Database roles:** single Prisma connection; least privilege is enforced at the API layer.
- **Sensitive columns:** `password_hash`, `gcash_qr` never selected by default; `password_hash` never serialized; `gcash_qr` only via API-2 and, for the settings preview, API-11 GET to the signed-in admin (v1.4).

---

## 9. Migrations

- **Tool:** Prisma Migrate.
- **Naming:** `NNNN_short_description`.
- **Rules:** one logical change per migration; never edited after merge; down migration for each (`down.sql` beside `migration.sql`, applied by hand newest first; Prisma does not run it); destructive changes in two releases.
- **Prisma limits:** CHECK constraints, `uq_users_username` (expression) and `uq_movements_order_ingredient_reason` (partial) exist only as raw SQL. Remove any `DROP` lines for them that `prisma migrate dev` generates.

| ID | Order | Name | Creates / changes | Depends on | Reversible |
|---|---|---|---|---|---|
| MIG-1 | 0001 | create_catalog | TBL-2, TBL-3, TBL-4, TBL-5, TBL-6, TBL-7 | none | Yes |
| MIG-2 | 0002 | create_orders | TBL-8, TBL-9, TBL-10 | MIG-1 | Yes |
| MIG-3 | 0003 | create_stock_movements | TBL-11, IDX-11 to IDX-15 (without `fk_movements_user_id`) | MIG-1, MIG-2 | Yes |
| MIG-4 | 0004 | create_users_settings | TBL-1, TBL-12, IDX-1, `fk_movements_user_id` | MIG-3 | Yes |
| MIG-5 | — | seed_reference | Seed 10.1, implemented as `prisma/seed.ts` (`npm run db:seed`), not a SQL migration: the admin needs env vars and Argon2id | MIG-1..4 | Yes (delete seeded rows, restore admin from env) |
| MIG-6 | 0005 | add_session_version | TBL-1 `session_version INTEGER NOT NULL DEFAULT 1` (Phase 3: invalidates other sessions on credential change) | MIG-4 | Yes |

---

## 10. Seed and Test Data

### 10.1 Reference Data

**Series:**

| slug | name | sort_order |
|---|---|---|
| refreshers | Refreshers | 1 |
| lemon-soda | Lemon Soda | 2 |
| yakult-fusion | Yakult Fusion | 3 |

**Products (24):**

| series | products |
|---|---|
| refreshers | Honey Lemon, Orange Honey Lemon, Cucumber Lemonade, Calamansi Lemonade, Classic Sugar-Free Lemonade, Mixed Berry Lemonade |
| lemon-soda | Strawberry, Lychee, Green Apple, Blueberry, Kiwi, Orange, Honey Peach, Watermelon |
| yakult-fusion | Original Lemon Yakult, Honey Lemon Yakult, Strawberry Yakult, Lychee Yakult, Green Apple Yakult, Blueberry Yakult, Kiwi Yakult, Orange Yakult, Honey Peach Yakult, Watermelon Yakult |

Each product gets variants M (4900) and L (5900). Add-ons: Nata de Coco (1000 → nata serving), Fruit Jelly (1000 → jelly serving).

**Ingredients (18):**

| slug | name | unit | low_threshold |
|---|---|---|---|
| cup-m | Cup Medium (16 oz) | pc | 100 |
| cup-l | Cup Large (22 oz) | pc | 100 |
| lemonade-base | Lemonade Base | ml | 5000 |
| flavor-strawberry | Strawberry Base | ml | 1000 |
| flavor-lychee | Lychee Base | ml | 1000 |
| flavor-green-apple | Green Apple Base | ml | 1000 |
| flavor-blueberry | Blueberry Base | ml | 1000 |
| flavor-kiwi | Kiwi Base | ml | 1000 |
| flavor-orange | Orange Base | ml | 1000 |
| flavor-honey-peach | Honey Peach Base | ml | 1000 |
| flavor-watermelon | Watermelon Base | ml | 1000 |
| honey | Honey | ml | 1000 |
| cucumber | Cucumber Base | ml | 1000 |
| calamansi | Calamansi Base | ml | 1000 |
| flavor-berry | Mixed Berry Base | ml | 1000 |
| yakult | Yakult Bottle | bottle | 50 |
| nata | Nata de Coco | serving | 100 |
| jelly | Fruit Jelly | serving | 100 |

**Recipe rule (seed generates all 48 variants, 162 recipe rows):**
- Every variant: `cup-m` 1 pc (M) or `cup-l` 1 pc (L); `lemonade-base` 180 ml (M) or 250 ml (L).
- Lemon Soda and Yakult series flavor variants: `flavor-<flavor>` 30 ml (M) or 40 ml (L).
- Yakult Fusion series: `yakult` 1 bottle per drink, plus `flavor-<flavor>` 30/40 ml for flavored variants; Honey Lemon Yakult uses `honey` 30/40 ml instead.
- Refreshers: Honey Lemon → `honey` 30/40 ml; Orange Honey Lemon → `flavor-orange` + `honey` 20/25 ml each; Cucumber Lemonade → `cucumber` 30/40 ml; Calamansi Lemonade → `calamansi` 30/40 ml; Classic Sugar-Free → none extra; Mixed Berry Lemonade → `flavor-berry` 30/40 ml.
- Add-on consumption: nata → 1 serving `nata`; jelly → 1 serving `jelly` per add-on per drink.

**Settings:** singleton id 1, shop_name "Lelelemon", catalog_version 1.

**Admin:** created from `ADMIN_USERNAME` (default `admin`) and `ADMIN_PASSWORD` (required; no password in code; forced change) hashed with Argon2id. The local default `12345678` goes in `.env.local`; the seed refuses it in production.

### 10.2 Development Data

- Generate 30 fake orders over the past 14 days with a script; reset via `prisma migrate reset && prisma db seed`.

### 10.3 Test Data

- Deterministic fixture IDs in `tests/fixtures/catalog.ts`: 1 series, 2 products, 4 variants, 6 ingredients, 2 addons.
- Test admin: username `testadmin`, password from env `TEST_ADMIN_PASSWORD`.

### 10.4 Rules

- Never seed real personal data.
- Seed uses upserts keyed on slug; running twice creates no duplicates.
- Seed refuses to reset admin unless `FORCE_RESET_ADMIN=true`.

---

## 11. Critical Queries and Performance

| ID | Query purpose | Endpoint / feature | Tables | Frequency | Target | Index |
|---|---|---|---|---|---|---|
| Q-1 | Login lookup | API-3 | users | medium | < 10 ms | IDX-1 |
| Q-2 | Daily sales for range | API-5 | orders | medium | < 50 ms | IDX-7 |
| Q-3 | Stock per ingredient | API-2, API-6, API-7 | stock_movements | high | < 50 ms | IDX-12 |
| Q-4 | 7-day ingredient usage (velocity) | API-6 | stock_movements, orders | medium | < 100 ms | IDX-14 |
| Q-5 | Top drinks in range | API-5 | order_items, orders, product_variants | medium | < 80 ms | IDX-8, IDX-9 |
| Q-6 | Order idempotency check | API-1 | orders | high | < 5 ms | PK |
| Q-7 | Movement log page | API-9 | stock_movements | medium | < 50 ms | IDX-14 |
| Q-8 | Full catalog pull | API-2 | series, products, variants, recipes, addons, ingredients | low | < 50 ms | IDX-2, IDX-3 |

- **Pagination:** offset for admin lists; no pagination for catalog.
- **N+1:** catalog loads each table once with `include`; dashboard uses two aggregate queries.
- **Aggregations:** computed per request; volume ≤ 550k movement rows, covered by IDX-12 and IDX-14. Precompute only if Q-4 exceeds 100 ms.
- **Connection pool:** Neon pooled URL; Prisma singleton.

---

## 12. Data Lifecycle

| Data | Retention | Deletion method | Notes |
|---|---|---|---|
| Orders and items | 3 years | none in v1 | never hard deleted |
| Stock movements | 3 years | none in v1 | append-only |
| Users | lifetime | replaced credentials | single admin |
| Settings and QR | lifetime | QR overwritten or removed | |
| Vercel logs | 30 days | platform | no PII |

- **Audit trail:** `stock_movements` records who and when for manual changes; voids record time and reason on orders.
- **Personal data:** admin username only; no customer data.
- **Backups:** Neon PITR 7 days; monthly CSV export of orders and movements.
- **Encryption:** TLS in transit; platform encryption at rest.

---

## 13. Traceability Matrix

| PRD / TRD ID | Tables | Endpoints | Notes |
|---|---|---|---|
| US-1 | TBL-2, TBL-3, TBL-4, TBL-7 | API-2 | menu from catalog |
| US-2 | TBL-8, TBL-9 | API-1, API-13 | cash order |
| US-3 | TBL-8, TBL-12 | API-1, API-2, API-11 | GCash QR |
| US-4 | TBL-6, TBL-11 | API-1 | recipe deduction ledger |
| US-5 | TBL-5, TBL-6, TBL-11 | API-2 | availability from snapshot |
| US-6 | TBL-8, TBL-9, TBL-10, TBL-11 | API-1, API-2 | idempotent sync |
| US-7 | TBL-8, TBL-9 | API-5 | dashboard |
| US-8 | TBL-5, TBL-11 | API-6 | restock |
| US-9 | TBL-5, TBL-11 | API-7, API-8, API-9 | inventory |
| US-10 | TBL-4, TBL-7, TBL-12 | API-10 | prices + catalog version |
| US-11 | TBL-1, TBL-12 | API-11, API-12 | account + QR |
| US-12 | TBL-8, TBL-11 | API-13, API-14 | void |

---

## 14. Changes to TRD

| TRD item | Change | Reason |
|---|---|---|
| API-12 path | `/api/v1/admin/account` instead of `change-password` | Also changes username in one endpoint |
| TRD 2.4 QR storage | `bytea` in `settings` confirmed | No extra service |

---

## 15. Validation Checklist

- [x] Every table has PK, created_at, updated_at
- [x] Every FK has an index and defined delete behavior
- [x] Every PRD data requirement maps to a table or column
- [x] No floating-point money columns
- [x] Sensitive columns identified and excluded by default
- [x] Every index names its query
- [x] Every migration has a rollback
- [x] Schema builds from empty by running all migrations in order
- [x] Seeds are upsert-based and repeatable
- [x] Access rules cover every table

---

# DOC 5: IMPLEMENTATION PLAN

## 1. Plan Overview

### 1.1 Build Strategy

- **Approach:** vertical slices; each phase leaves the project working and testable.
- **Order:** foundation, database, auth, kiosk core, sync, admin, hardening, testing, deployment.
- **Working rules:**
  - One phase at a time, one task at a time.
  - Commit after every passing task (Conventional Commits).
  - Update `.env.example` and README whenever setup changes.
  - If a doc is wrong, fix the doc first, then the code.

### 1.2 Phase Summary

| Phase | Name | Delivers | Covers | Gate |
|---|---|---|---|---|
| 1 | Foundation | Next.js + Tailwind tokens + PWA shell + health | TRD 2.5, 2.6 | lint, test, health pass |
| 2 | Database | Prisma schema, migrations, seed | Doc 4 | reset + double seed pass |
| 3 | Auth | Login, forced change, session, guard | US-11, SEC-1..4, SEC-14 | auth tests pass |
| 4 | Kiosk core | Menu, cart, cash, GCash, offline store | US-1..5 | kiosk E2E pass |
| 5 | Sync | API-1, API-2, sync client, idempotency | US-6, FAIL-1 | replay test passes |
| 6 | Admin | Dashboard, restock, inventory, prices, orders, settings | US-7..12 | admin tests pass |
| 7 | Hardening | SEC-5..14, failure tests | TEST-1..17 | security checks pass |
| 8 | Testing and polish | Coverage, a11y, responsive, cleanup | TEST-1..17 | quality gates pass |
| 9 | Deployment | Vercel, Neon, kiosk install, monitoring | DEP-1..4 | smoke tests pass |

### 1.3 Assumptions and Open Questions

See G.2. No open questions.

---

## 2. How to Use the Prompts

Paste each phase prompt into the coding agent. Run validation, tick the checklist, pass the gate, then move on.

### 2.1 Master Prompt Template

```
ROLE
You are a senior full-stack engineer working on Lelelemon Kiosk.

OBJECTIVE
{{One sentence: what must exist when this task is done.}}

CONTEXT
The product blueprint is BLUEPRINT.md in the project root (Docs 1 to 5).
Current state: {{what already works}}.
This task implements: {{IDs}}.

INPUT
Read first: {{files and sections}}.

OUTPUT
{{Exact files to create or change, and commands to run.}}

CONSTRAINTS
- Follow the stack and conventions in TRD Sections 2.4 to 2.6.
- Do not add libraries, services, or features not in the docs.
- Do not change files outside the scope of this task.

DO / DON'T
DO: write complete files, handle errors, keep naming consistent with the docs.
DON'T: leave TODOs, placeholder logic, hard-coded secrets, or partial snippets.

PROCESS
1. Read the input files and restate the task in two lines.
2. List the files you will touch.
3. Implement in small steps.
4. Run the validation.
5. Report what changed and anything you could not verify.

QUALITY CRITERIA
- Matches the IDs listed in CONTEXT.
- Passes lint and tests.
- No unused code or dead files.

EDGE CASES
{{List: empty input, invalid input, duplicates, permission denied, server error.}}

VALIDATION
{{Commands to run and exact results expected.}}
```

---

## 3. Phases

### PHASE 1: Foundation

**Goal:** runnable skeleton with tokens, PWA shell, config, health, tests.
**Covers:** TRD 2.4 to 2.6, 5.2; Doc 3 tokens.

**Checklist**
- [ ] Next.js 15 + TypeScript strict + Tailwind + ESLint + Prettier initialized
- [ ] Structure per TRD 2.5
- [ ] CSS tokens light + dark in `globals.css`; Fredoka + Inter in `public/fonts`
- [ ] Serwist PWA: manifest, icons, offline shell, `skipWaiting` reload prompt
- [ ] `lib/env.ts` with Zod validation, fails fast
- [ ] `lib/logger.ts`, `/api/v1/health` (API-15)
- [ ] Vitest configured with a passing sample test
- [ ] `.env.example`, README setup commands, `.gitignore`

**Prompt**

```
ROLE
You are a senior full-stack engineer setting up the project foundation for Lelelemon Kiosk.

OBJECTIVE
Create a runnable Next.js 15 skeleton with design tokens, PWA shell, config, logging, health endpoint, and test runner.

CONTEXT
BLUEPRINT.md is in the project root. This is Phase 1 of Doc 5. Nothing is built yet. The repo folder already holds three menu images; leave them.

INPUT
Read: Doc 2 Sections 2.4 to 2.6 and 5.2; Doc 3 Part B Sections 2, 3, 4.

OUTPUT
- Project per TRD 2.5, with only the folders needed by Phase 1
- globals.css with the exact light and dark tokens from Doc 3 Section 2
- public/fonts with Fredoka and Inter woff2; @font-face declarations
- src/lib/env.ts, src/lib/logger.ts, src/app/api/v1/health/route.ts
- src/app/manifest.ts, src/sw.ts, PWA icons in public/icons
- .env.example, README.md, .gitignore, vitest.config.ts, one sample test

CONSTRAINTS
- Stack only: Next.js 15, React 19, TypeScript, Tailwind 3, Serwist, Zod, Vitest.
- No business features, no Prisma yet, no auth yet.
- No hard-coded hex outside the token definitions.

DO / DON'T
DO: use CSS variables for all colors; make /kiosk render a placeholder page; make /api/v1/health return {"success":true,"data":{"status":"ok"},"error":null}.
DON'T: add UI libraries, component kits, or extra example pages.

PROCESS
1. Restate stack and structure.
2. Scaffold, add tokens and fonts, add PWA, add env/logger/health, add test.
3. Run lint, typecheck, test, build, dev; fix failures.

EDGE CASES
- Missing required env var: process exits naming the variable.
- Service worker must not cache /api routes.

VALIDATION
npm run lint && npm run typecheck && npm test && npm run build; GET /api/v1/health returns 200 with the standard shape.
```

**Gate:** README steps work from a fresh clone; lint, typecheck, test, build pass; health returns 200.

---

### PHASE 2: Database

**Goal:** full schema by migrations, seed, query helpers.
**Covers:** Doc 4 Sections 2 to 10, MIG-1 to MIG-5.

**Checklist**
- [ ] Prisma schema with all 12 tables, constraints, indexes from Doc 4
- [ ] Migrations MIG-1 to MIG-4 in order, each reversible; MIG-5 reference seed as `prisma/seed.ts`
- [ ] Seed: series, 24 products, 48 variants, ingredients, recipes by the rule, addons, settings, admin from env (hashed)
- [ ] Seed repeatable (upsert on slug), admin reset guarded by `FORCE_RESET_ADMIN`
- [ ] `lib/stock.ts`: recipe expansion for a cart, stock sum query, availability
- [ ] `lib/money.ts`: centavos helpers, change calculation, formatting
- [ ] Unit tests: TEST-2, TEST-4, TEST-9
- [ ] Schema check test confirms tables and unique constraints exist

**Prompt**

```
ROLE
You are a senior backend engineer implementing the database layer for Lelelemon Kiosk.

OBJECTIVE
Implement the complete schema from Doc 4 as reversible Prisma migrations with a repeatable seed and the stock and money domain helpers.

CONTEXT
Phase 1 is done. This is Phase 2 of Doc 5. No tables exist yet.

INPUT
Read: Doc 4 in full; Doc 2 Sections 2.4 and 5.6; Doc 1 US-4, US-5, US-8.

OUTPUT
- prisma/schema.prisma, prisma/migrations for MIG-1 to MIG-4, prisma/seed.ts for MIG-5 (reference seed)
- src/lib/db.ts, src/lib/stock.ts, src/lib/money.ts
- tests/unit/stock.test.ts, tests/unit/money.test.ts, tests/fixtures/catalog.ts
- tests/integration/schema.test.ts

CONSTRAINTS
- PostgreSQL only. Constraints and indexes exactly as Doc 4; partial unique index on stock_movements must exist (raw SQL in migration if Prisma cannot express it).
- No stored stock balance column.
- No hard-coded admin password; read ADMIN_USERNAME and ADMIN_PASSWORD from env.

DO / DON'T
DO: upsert seeds on slug; make price and threshold checks DB-level; document the recipe rule in seed code comments.
DON'T: add tables or columns not in Doc 4; use floats for money.

PROCESS
1. Write schema and migrations in MIG order.
2. Reset, migrate, seed twice, count rows to confirm no duplicates.
3. Implement money.ts and stock.ts with pure functions.
4. Write tests; run the suite; report mismatches found in Doc 4.

EDGE CASES
- Same ingredient twice in one cart (aggregate before writing movements).
- Add-on stock and drink stock in the same availability check.
- Ingredient at exactly the required quantity counts as available.
- Restock sort with zero sales.

VALIDATION
npx prisma migrate reset --force && npx prisma db seed && npx prisma db seed; npm test; show table list and row counts.
```

**Gate:** empty DB builds from migrations; down/up works; seed twice creates no duplicates; TEST-2, TEST-4, TEST-9 pass.

---

### PHASE 3: Authentication and Authorization

**Goal:** admin login, session, forced password change, route guard.
**Covers:** US-11, API-3, API-4, API-12, SEC-1..4, SEC-14, FLOW-6.

**Checklist**
- [ ] Auth.js v5 credentials provider with Argon2id verification
- [ ] Login, logout, account endpoints with standard shapes
- [ ] Lockout after 5 failures for 15 minutes (SEC-4)
- [ ] Middleware: `/admin/*` except login requires session; forced-change redirect to `/admin/settings?force=1` for all admin pages and APIs except account update and logout
- [ ] Login page SCR-6 and forced-change form
- [ ] Tests: TEST-6, TEST-13, wrong password generic message, session expiry

**Prompt**

```
ROLE
You are a senior backend engineer specializing in authentication, working on Lelelemon Kiosk.

OBJECTIVE
Implement admin login, logout, session handling, forced first-login credential change, and the admin guard.

CONTEXT
Phases 1 and 2 are done. This is Phase 3 of Doc 5. Implements US-11, API-3, API-4, API-12, SEC-1..4, SEC-14.

INPUT
Read: Doc 2 Sections 3.3, 4.1, 4.2; Doc 4 TBL-1; Doc 3 SCR-6, SCR-11, FLOW-6; Doc 1 US-11.

OUTPUT
- src/lib/auth.ts, src/middleware.ts, route handlers for API-3, API-4, API-12
- SCR-6 page and SCR-11 credential form
- tests/integration/auth.test.ts

CONSTRAINTS
- Auth.js v5 + Argon2id; session cookie HttpOnly, SameSite=Lax, Secure in production, 12 h.
- Seed credentials are admin / 12345678 only from env; must_change_password starts true.
- Login errors never reveal whether the username exists.

DO / DON'T
DO: use timing-safe comparisons; reset failed_attempts on success; invalidate other sessions on password change by rotating a session version.
DON'T: trust client flags; expose password_hash in any response.

PROCESS
1. Implement auth config and helpers.
2. Implement endpoints and middleware.
3. Build login and settings forms.
4. Write and run tests.

EDGE CASES
- Username with uppercase input: lowercase before lookup.
- Locked account with correct password: still locked until expiry.
- Forced change with wrong current password: 401, flag unchanged.
- Direct API call to admin API while must_change_password: 403 PASSWORD_CHANGE_REQUIRED.

VALIDATION
npm test -- auth; manual: login → forced redirect → change credentials → dashboard loads; old password fails.
```

**Gate:** TEST-6, TEST-13 pass; admin pages and APIs reject unauthenticated requests.

---

### PHASE 4: Kiosk Core

**Goal:** staff can complete cash and GCash orders fully offline with local stock deduction and availability.
**Covers:** US-1..5, FR-1..8, FR-19, SCR-1..5, FLOW-1, FLOW-2, CMP-1..9.

**Checklist**
- [ ] Dexie DB: catalog, settings, cart, outbox, localMovements, meta (lastSync, catalogVersion, pending count)
- [ ] Catalog bootstrap: fetch API-2 when online, store; load from cache offline
- [ ] SCR-1 menu by series, SCR-2 cart, SCR-3 cash, SCR-4 GCash, SCR-5 complete
- [ ] Receipt snapshot prices; recipes expanded with `lib/stock.ts`; add-on consumption included
- [ ] Availability = snapshot stock + local stock-in? none on kiosk − pending local sale movements; unavailable cards disabled with label
- [ ] Order completion writes order + items + addons + movements + outbox row in one Dexie transaction, then updates UI
- [ ] Pending count and offline pill (FR-19)
- [ ] SCR-12 kiosk setup: key entered once, tested with API-2, stored in IndexedDB only; menu blocked while no valid key; 401 on sync clears key and returns to SCR-12 keeping the outbox (FR-21, TEST-16)
- [ ] Build check: `KIOSK_API_KEY` value is absent from `.next` client bundles
- [ ] PWA offline launch verified

**Prompt**

```
ROLE
You are a senior frontend engineer building the offline-first kiosk for Lelelemon Kiosk.

OBJECTIVE
Build the kiosk screens and local IndexedDB store so staff can complete cash and GCash orders with no network, deducting stock locally and marking out-of-stock drinks unavailable.

CONTEXT
Phases 1 to 3 are done. This is Phase 4 of Doc 5. Implements US-1 to US-5, SCR-1 to SCR-5, FLOW-1, FLOW-2.

INPUT
Read: Doc 3 SCR-1 to SCR-5 and Part B in full; Doc 1 US-1 to US-5; Doc 2 ADR-2, ADR-3; Doc 4 TBL-8 to TBL-11.

OUTPUT
- src/lib/sync/dexie.ts, src/lib/sync/catalog.ts, src/lib/sync/availability.ts
- src/components/kiosk/*, src/app/(kiosk)/kiosk/* pages including SCR-12 setup
- tests/unit/availability.test.ts, tests/e2e/kiosk-offline.spec.ts, tests/e2e/kiosk-setup.spec.ts (TEST-16)

CONSTRAINTS
- Tokens from globals.css only; kiosk min touch target 56 px.
- Never call the network inside the order-completion path.
- Order UUID generated with crypto.randomUUID(); local display number from a counter in meta, shown on SCR-5 only and never sent; server assigns order_no.
- Prices from cart snapshot; totals integer centavos.
- Kiosk key comes only from user input on SCR-12 (Dexie meta.appKey); never read from NEXT_PUBLIC env, never logged.
- Re-check ingredient availability at Complete order; if short, block with "Ran out while ordering" and save nothing.

DO / DON'T
DO: request navigator.storage.persist() on first launch; keep cart in Dexie; disable buttons while pending; write with one atomic transaction.
DON'T: use localStorage for orders; mark an order complete before the local transaction resolves.

PROCESS
1. Build Dexie schema and pure availability function with tests.
2. Build UI screens with all states from Doc 3.
3. Wire order completion and pending counter.
4. Run Playwright offline test TEST-11 (queue only; sync tested in Phase 5).

EDGE CASES
- IndexedDB unavailable: blocking screen.
- Storage quota error: "Order not saved. Try again."
- Cart item whose variant disappears after catalog refresh: block checkout with message.
- Double tap Complete order: second tap ignored.

VALIDATION
npm test; npx playwright test tests/e2e/kiosk-offline.spec.ts; manual check at 1024x768 and 1280x800 with network off.
```

**Gate:** full order flow works with network disabled; availability, change, and persistence behave per tests.

---

### PHASE 5: Sync

**Goal:** kiosk outbox syncs idempotently to the cloud; catalog and stock snapshot refresh.
**Covers:** US-6, API-1, API-2, FR-9..11, FAIL-1.

**Checklist**
- [ ] `lib/api/guards.ts`: kiosk key check (timing-safe), standard responses
- [ ] API-1 validates payload with Zod (1 MB body cap), processes each order in its own transaction, checks variant/ingredient ids, recomputes total from item and addon prices (reject `TOTAL_MISMATCH`), enforces cash ≥ total and `change = cash − total` (reject `INVALID_CASH`), recomputes sale movements from server recipes, inserts with `ON CONFLICT (id) DO NOTHING RETURNING id`, returns accepted/duplicates/rejected
- [ ] API-2 returns full catalog, stock sums, settings (QR base64), version; short-circuits when version matches
- [ ] Sync client: flush on online event, every 60 s, after each order; exponential backoff 2 s to 5 min; pull catalog then refresh availability
- [ ] Sync pill states: Online, Offline, Syncing, Paused
- [ ] Client keeps rejected orders in outbox with code and message; retries only network/5xx failures, never validation rejections
- [ ] Sync 401 clears `meta.appKey` and returns kiosk to SCR-12, outbox preserved
- [ ] Tests: TEST-1, TEST-7, TEST-11, TEST-17

**Prompt**

```
ROLE
You are a senior full-stack engineer implementing offline sync for Lelelemon Kiosk.

OBJECTIVE
Implement the idempotent order sync API, the catalog and snapshot API, and the kiosk sync client with retries.

CONTEXT
Phase 4 is done: the kiosk queues orders. This is Phase 5 of Doc 5. Implements US-6, API-1, API-2, FAIL-1.

INPUT
Read: Doc 2 Sections 3.3, 4.1, ADR-1..4; Doc 4 TBL-8 to TBL-11; Doc 1 US-6.

OUTPUT
- src/app/api/v1/sync/orders/route.ts, src/app/api/v1/sync/catalog/route.ts
- src/lib/sync/client.ts, src/lib/api/responses.ts, src/lib/api/guards.ts
- tests/integration/sync.test.ts, tests/e2e/kiosk-sync.spec.ts

CONSTRAINTS
- Server recomputes movements from recipes and recomputes total and change from stored item/addon prices; never trusts client totals, change, or stock quantities.
- Each order runs in its own DB transaction: insert order (`ON CONFLICT (id) DO NOTHING RETURNING id`), then items, addons, movements. A failure rolls back only that order and adds it to `rejected`.
- Rejected orders stay in outbox with code and message; duplicates and accepted are removed.
- No new libraries.

DO / DON'T
DO: test replay by posting the same batch twice; log counts only, not payloads.
DON'T: accept partial orders inside one transaction; accept requests without the kiosk key.

PROCESS
1. Implement guards and response helpers.
2. Implement API-1 and API-2 with tests.
3. Implement sync client and pill states.
4. Run integration and Playwright sync test.

EDGE CASES
- Order references deactivated variant: reject with UNKNOWN_REFERENCE.
- 200 orders in queue: chunk 25 per request.
- Network drops mid-response: retry, duplicates accepted via idempotency.
- Empty outbox: no request.

VALIDATION
npm test -- sync; npx playwright test tests/e2e/kiosk-sync.spec.ts; post same batch twice with curl and show row counts.
```

**Gate:** TEST-1, TEST-7, TEST-11 pass; replaying a batch creates no new rows.

---

### PHASE 6: Admin

**Goal:** owner can see sales and stock, restock, edit prices, void orders, change credentials from anywhere.
**Covers:** US-7..12, API-5..11, API-13, API-14, SCR-7..11, FLOW-4, FLOW-5.

**Checklist**
- [ ] Sidebar shell (desktop, tablet rail, mobile drawer) with 5 items
- [ ] SCR-7 dashboard: cards, 7d/30d toggle, Recharts line chart, top 5 drinks, restock top 5, last sync + stale banner
- [ ] SCR-8 inventory: table with status, stock-in/adjust dialog, movement log
- [ ] SCR-9 prices: grouped inputs, dirty bar, save
- [ ] SCR-10 orders: list, detail, void dialog, voided styling
- [ ] SCR-11 settings: credentials, QR upload/remove, shop name
- [ ] All APIs with Zod validation and tests: TEST-3, TEST-8, TEST-10, TEST-14

**Prompt**

```
ROLE
You are a senior full-stack engineer building the cloud admin for Lelelemon Kiosk.

OBJECTIVE
Implement the admin APIs and screens for dashboard, inventory, prices, orders, and settings.

CONTEXT
Phases 1 to 5 are done: kiosk and sync work. This is Phase 6 of Doc 5. Implements US-7 to US-12, SCR-7 to SCR-11.

INPUT
Read: Doc 3 Part B, SCR-7 to SCR-11, FLOW-4 and FLOW-5; Doc 2 Sections 3.3 and 3.4; Doc 1 US-7 to US-12; Doc 4 queries Q-2 to Q-7.

OUTPUT
- Route handlers for API-5 to API-11, API-13, API-14
- src/components/admin/*, src/components/ui/*, admin pages
- tests/integration/admin.test.ts, tests/unit/restock.test.ts, tests/unit/reporting.test.ts

CONSTRAINTS
- Dashboard excludes VOIDED orders; groups by created_at_client at Asia/Manila; fills zero days.
- Stock-in and adjustment require user_id from session; increments catalog_version only on price or QR change.
- Recharts only on the dashboard; tokens only.

DO / DON'T
DO: reuse one table, badge, dialog, toast component; disable save while pending; guard unsaved changes on Prices.
DON'T: compute stock in JS by fetching all movements; use SQL SUM queries.

PROCESS
1. Implement query helpers and APIs with tests.
2. Build UI components and screens.
3. Wire each screen to APIs; handle loading, empty, error, success.
4. Verify each flow at 360 and 1440 px in both themes.

EDGE CASES
- Day with no sales inside range shows zero point.
- Unknown ingredient id: 404.
- Void already voided: 409.
- QR over 200 KB or wrong MIME: 400.
- Stale dashboard when last sync over 12 h: banner.

VALIDATION
npm test; run through FLOW-4, FLOW-5, FLOW-6 manually; show API responses for empty dashboard and normal dashboard.
```

**Gate:** every admin flow works; tests for dashboard, restock, inventory, prices, void, QR pass.

---

### PHASE 7: Security Hardening

**Goal:** all planned controls verified.
**Covers:** SEC-1..14, TRD 4.2 to 4.4, FAIL-4, FAIL-6, FAIL-8.

**Checklist**
- [ ] CSP, security headers, nosniff, frame-ancestors none
- [ ] Origin check on mutating admin routes (SEC-7)
- [ ] Every route checked for auth/key; admin APIs reject during forced-change
- [ ] Rate limits on login and sync (SEC-11)
- [ ] QR upload magic-byte and size validation (SEC-10)
- [ ] `npm audit --audit-level=high` clean
- [ ] Secrets scan of repo and history
- [ ] Build check: `KIOSK_API_KEY` value absent from `.next/static` and all client bundles
- [ ] Seed guard verified: production seed aborts when `ADMIN_PASSWORD` is unset or `12345678`
- [ ] Security tests for each SEC item (including TEST-16, TEST-17)

**Prompt**

```
ROLE
You are an application security engineer hardening Lelelemon Kiosk.

OBJECTIVE
Verify and fix every control in TRD Section 4 so there are no open high or critical findings.

CONTEXT
All features are built. This is Phase 7 of Doc 5.

INPUT
Read: Doc 2 Section 4; Doc 4 Section 8; the full codebase.

OUTPUT
- Findings table (ID, location, issue, severity, fix status)
- Targeted fixes and security tests
- Updated .env.example if config changed

CONSTRAINTS
- Minimal targeted fixes; do not weaken controls to pass tests.
- No new security products; use existing stack.

DO / DON'T
DO: check every route and server action; verify the kiosk key path; confirm QR is never returned without the key.
DON'T: rely on client checks; log secrets; expose stack traces.

PROCESS
1. Walk SEC-1 to SEC-14 against the code.
2. Record findings with severity.
3. Fix high and critical first, then medium.
4. Add a test per fix; run audit and secrets scan.

EDGE CASES
- Wrong key of same length (timing-safe compare).
- Malformed JSON and oversized body (limit 1 MB on sync, 256 KB on others).
- Repeated failed logins from different IPs for same username.
- Password change while another session is open.

VALIDATION
npm test; npm audit; show the findings table with all items closed or explained.
```

**Gate:** no open high/critical findings; security tests pass.

---

### PHASE 8: Testing and Polish

**Goal:** full test plan passes, quality gates met, UI polished.
**Covers:** TRD 4.5 to 4.8, TEST-1..17, launch criteria.

**Checklist**
- [ ] Every TEST-x implemented and passing
- [ ] Coverage targets on money and stock
- [ ] Playwright E2E for FLOW-1, FLOW-2, FLOW-3, FLOW-4, FLOW-5, FLOW-6
- [ ] Responsive check at 360, 390, 768, 1024, 1280x800, 1440; both themes
- [ ] Accessibility pass: keyboard, focus, labels, contrast, reduced motion
- [ ] Copy matches Doc 3 Section 11
- [ ] No console errors, TODOs, or dead code
- [ ] README accurate

**Prompt**

```
ROLE
You are a senior QA-minded engineer closing out Lelelemon Kiosk.

OBJECTIVE
Make the test suite match TRD 4.6, pass quality gates, and clean up the UI and code for release.

CONTEXT
Phases 1 to 7 are done. This is Phase 8 of Doc 5.

INPUT
Read: Doc 2 Sections 4.5 to 4.8; Doc 1 Section 5.3; Doc 3 Part B Section 10 and Section 11; Doc 5 Section 6.2.

OUTPUT
- Missing tests for TEST-1 to TEST-17 and every P0 acceptance criterion
- Accessibility and responsive fixes
- Cleanup commits and updated README

CONSTRAINTS
- Tests deterministic; no real external services.
- Do not add features or loosen tests.

DO / DON'T
DO: test offline, replay, void twice, forced change, QR errors, empty dashboard.
DON'T: test implementation details; depend on test order.

PROCESS
1. Map P0 criteria to tests; list gaps.
2. Write missing tests; fix failures at the cause.
3. Manual responsive, theme, and keyboard pass on kiosk and admin.
4. Re-run everything.

EDGE CASES
- Empty DB vs populated DB.
- Manila midnight boundary in dashboard tests.
- Playwright offline mode with service worker already active.

VALIDATION
npm run lint && npm run typecheck && npm test && npm run test:e2e; show coverage for lib/money.ts and lib/stock.ts.
```

**Gate:** all quality gates in TRD 4.8 pass; every Critical and High FAIL-x has a passing test.

---

### PHASE 9: Deployment

**Goal:** live on Vercel + Neon, kiosk installed, monitoring and backup tested.
**Covers:** TRD Section 5, DEP-1..4.

**Checklist**
- [ ] Neon production project, pooled and direct URLs
- [ ] Vercel project with production env vars
- [ ] GitHub Actions: lint, typecheck, test, build on push
- [ ] `prisma migrate deploy` and seed admin with env password
- [ ] UptimeRobot ping on `/api/v1/health`
- [ ] Kiosk installed on shop device, persistent storage granted, offline launch verified
- [ ] Owner given admin URL and forced to change password on first login
- [ ] Backup tested (Neon restore to branch); rollback tested (Vercel Instant Rollback)
- [ ] README and runbook complete

**Prompt**

```
ROLE
You are a senior DevOps-minded engineer deploying Lelelemon Kiosk.

OBJECTIVE
Deploy the app to Vercel with Neon Postgres, configure CI, monitoring, backup, rollback, and install the kiosk.

CONTEXT
Phases 1 to 8 are done and tests pass. This is Phase 9 of Doc 5.

INPUT
Read: Doc 2 Section 5; Doc 4 Sections 9, 10, 12; Doc 1 Section 5.3.

OUTPUT
- .github/workflows/ci.yml, vercel.json if needed
- Production env list (names only in docs)
- Deploy, migrate, seed, smoke test results
- Runbook section in README

CONSTRAINTS
- Only Vercel + Neon + GitHub Actions + UptimeRobot.
- No secrets in the repo or logs.
- Production admin password must not stay the default after the owner's first login.

DO / DON'T
DO: deploy to preview first; run migrate deploy before smoke tests; verify rollback on a preview deployment.
DON'T: run migrate reset in production; skip the restore test.

PROCESS
1. Create Neon project and Vercel project; set env vars.
2. Add CI workflow and confirm it runs.
3. Deploy, migrate, seed, smoke test.
4. Install PWA on the shop device; test offline order and sync.
5. Test restore and rollback; write runbook.

SMOKE TESTS
/api/v1/health 200; kiosk loads and sells offline; pending clears online; admin login forced change; dashboard shows the order; stock-in updates stock; prices save.

VALIDATION
Show CI run, production smoke results, offline sync result on the device, restore and rollback results.
```

**Gate:** production smoke tests pass; monitoring active; rollback and restore tested; owner changed default password.

---

## 4. Progress Tracker

| Phase | Status | Started | Finished | Notes / blockers |
|---|---|---|---|---|
| 1 Foundation | Done, awaiting gate review | 2026-12-20 | 2026-12-20 | Fonts self-hosted from @fontsource-variable; postcss/semver overridden for npm audit |
| 2 Database | Not started | | | |
| 3 Auth and access | Not started | | | |
| 4 Kiosk core | Not started | | | |
| 5 Sync | Not started | | | |
| 6 Admin | Not started | | | |
| 7 Security hardening | Not started | | | |
| 8 Testing and polish | Not started | | | |
| 9 Deployment | Not started | | | |

---

## 5. Risks and Contingencies

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Docs contradict each other | Low | High | Stop, fix the doc, continue |
| AI tool drifts from the spec | Medium | Medium | Small tasks, validate, commit often |
| Scope creep (recipe editor, printing, GCash API) | High | Medium | Anything not in PRD goes to "later" list |
| Offline storage cleared | Medium | Critical | Persistent storage, pending count, frequent sync |
| Recipe seed does not match real pours | Medium | High | Audit shift counts week 1; developer fixes seed |
| Service worker stale after deploy | Medium | Medium | skipWaiting + reload prompt |

---

## 6. Failure and Loophole Review

### 6.1 Areas to Check

All six areas walked against every P0 flow, endpoint, and table below.

### 6.2 Failure Register

| ID | Related IDs | What goes wrong | How it happens | Severity | Prevention | Test |
|---|---|---|---|---|---|---|
| FAIL-1 | US-6, API-1, CON-8 | Order synced twice; stock deducted twice | Network drops after server commit; kiosk retries | Critical | Order UUID PK; `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING id` — no returned row means duplicate, items and movements skipped; unique index `uq_movements_order_ingredient_reason`; one transaction per order | TEST-1 |
| FAIL-2 | US-6, NFR-4 | Queued offline orders lost | OS clears browser storage under pressure or user clears data | Critical | `navigator.storage.persist()` on first launch (warn if denied); sync immediately after each order and every 60 s online; pending count always visible; `beforeunload` warning while pending > 0; operational rule: pending must be 0 before closing shop. Residual risk accepted: manual "Clear site data" or device loss cannot be recovered in-browser | TEST-11, TEST-12 |
| FAIL-3 | US-11, SEC-14 | Anyone logs in as admin with default password | Seeded admin / 12345678 exposed on public URL | Critical | Seed sets `must_change_password=true` and refuses to run in production if `ADMIN_PASSWORD` unset or equals `12345678`; middleware redirects every admin page and returns 403 `PASSWORD_CHANGE_REQUIRED` on every admin API except account update and logout; flag clears only after valid current-password change | TEST-6 |
| FAIL-4 | API-1, API-2, SEC-13 | Fake orders or catalog scraped | Sync endpoints called without key, or key extracted from public JS bundle | High | Required `x-kiosk-key`, `crypto.timingSafeEqual`, 401; 60 req/min per IP; key entered once on SCR-12 and stored in IndexedDB, never in bundle or `NEXT_PUBLIC_*`; build check test; rotate via env and re-enter on device; 401 clears key and returns to SCR-12 keeping outbox | TEST-7, TEST-16 |
| FAIL-5 | US-5, ADR-3, FR-8 | Kiosk sells a drink that is actually out of stock | Snapshot stale while offline; pending sales not subtracted | High | `available = snapshot[ingredient] − pendingLocalSaleMovements[ingredient] >= recipeNeed`; recompute after every local order and sync; re-check all ingredients at Complete order and block "Ran out while ordering" without saving | TEST-4 |
| FAIL-6 | US-10, FR-20 | Old order's price changes after price edit | Price read live from catalog when viewing order | High | Snapshot `unit_price_centavos`, `product_name`, `size` on order items and `price_centavos`, `addon_name` on add-ons at order creation; order stores `total_centavos`; reports and order views read only stored values | TEST-10 |
| FAIL-7 | US-12, API-14, CON-8 | Void reverses stock twice | Owner double-clicks Void or retries | High | One transaction: `UPDATE orders SET status='VOIDED', voided_at=now(), void_reason=$2 WHERE id=$1 AND status='PAID' RETURNING id`; 0 rows → 409, nothing else runs; reverse movements `reason='void'`; unique partial index `(order_id, ingredient_id, reason)` as backstop | TEST-3 |
| FAIL-8 | US-2, CON-5, FR-22 | Order completed with cash below total or wrong total | Bypassing UI or manual API call | High | DB `ck_orders_cash` requires cash ≥ total for CASH and NULL for GCASH; server recomputes total = Σ(item price × qty) + Σ(addon price × qty), rejects `TOTAL_MISMATCH`; rejects `INVALID_CASH` if cash < total or change ≠ cash − total; client disables confirm while cash < total | TEST-5, TEST-17 |
| FAIL-9 | US-7, US-12, API-5 | Voided order still counted in sales | Dashboard query forgets status filter | High | Single shared query helper always sets `where: { status: 'PAID', created_at_client: { gte, lt } }`, used by cards, line graph, top drinks, average order, and restock velocity; order list shows both statuses | TEST-8 |
| FAIL-10 | API-1, US-6 | Whole batch rejected by one bad order | One order references unknown variant or has bad totals | High | Client chunks 25 per request; server loops orders, one DB transaction per order; failure rolls back only that order and adds `{ id, code, message }` to `rejected`; client deletes accepted and duplicates, keeps rejected, retries only network/5xx errors | TEST-1, TEST-11 |
| FAIL-11 | US-1, CON-11 | Same add-on charged twice on one drink | Rapid double tap on nata | Medium | Cart toggles add-on per line; UNIQUE (order_item_id, addon_id); button disabled while pending | — |
| FAIL-12 | US-7, ADR-6 | Order lands on wrong sales day | Kiosk clock wrong or UTC grouping | Medium | Group by `created_at_client AT TIME ZONE 'Asia/Manila'`; banner on the kiosk (kiosk only, as built in Phase 7) if its clock differs from the server by > 5 min | TEST-8 |
| FAIL-13 | US-6 | Old app version keeps running offline after deploy | Service worker serves cached build | Medium | Serwist `skipWaiting` + reload prompt; catalog version check forces fresh data | TEST-15 |
| FAIL-14 | US-3 | GCash QR missing or wrong on kiosk | Owner has not uploaded QR | Medium | Kiosk shows "No GCash QR set"; QR served in catalog snapshot; settings preview | — |
| FAIL-15 | US-4 | Stock drifts because recipe is wrong | Real pour differs from seeded recipe | Medium | Recipes are data; weekly count; adjustment movement with note | — |
| FAIL-16 | US-9, API-8 | Negative stock-in or zero amount | Malformed manual entry | Low | Zod schema qtyDelta non-zero, sign rules per reason | TEST-14 |
| FAIL-17 | SCR-1, NFR-6 | Long product name breaks card | Owner adds long name | Low | Line clamp 2 + ellipsis; title attribute | — |
| FAIL-18 | API-11 | Larger or non-image file uploaded as QR | Wrong file chosen | Low | Magic-byte check, 200 KB cap, DB CHECK octet_length | — |

**Area coverage:** input/logic FAIL-8, FAIL-10, FAIL-16; loopholes FAIL-1, FAIL-7, FAIL-11; access/abuse FAIL-3, FAIL-4; timing/data FAIL-5, FAIL-6, FAIL-12; user mistakes FAIL-2, FAIL-13; outside failures FAIL-2, FAIL-10, FAIL-14. No area N/A.

**Critical and High summary:** 10 items (FAIL-1 to FAIL-10). Each has prevention in the owning doc and a TEST-x. Critical/High without test: 0.

---

## 7. Adding a Feature After v1

Follows the BLUEPRINT template steps: describe, impact check (stop for approval), update docs with continued IDs, failure review, build on a branch, gate, stop for release approval.

### 7.1 Steps

| Step | Action | Stop? |
|---|---|---|
| 1. Describe | User states the feature; report gaps; ask once | Only if missing |
| 2. Impact check | List affected IDs, tables, screens, behavior at risk | STOP for approval |
| 3. Update docs | Add to Docs 1 to 4; new IDs; new migrations only | No |
| 4. Failure review | Section 6 on the feature only | Only if prevention needs a new feature |
| 5. Build | Branch, small slices, tests | No |
| 6. Gate | Tests + migrations up/down + staging smoke | STOP for release approval |

### 7.2 Feature Log

| ID | Feature | New or changed IDs | Status | Released |
|---|---|---|---|---|
| — | none yet | — | — | — |

Likely next features (not approved, do not build): thermal receipt printing, GCash verification API, recipe editor, multi-kiosk, CSV export.

---

## 8. Revision History

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-20 | Initial blueprint filled from approved intake: offline-first PWA kiosk + cloud admin. |
| 1.1 | 2026-12-20 | Failure review fixes written into owning docs: kiosk key moved out of bundle into SCR-12 setup (ADR-4, SEC-13, FR-21, TEST-16); server recomputes total and change (API-1, FR-22, TEST-17); atomic void update (API-14); per-order transactions with rejected list (API-1); seed refuses default password in production (SEC-14); availability re-check at completion (FAIL-5); FAIL-1 to FAIL-10 preventions expanded. |
| 1.2 | 2026-12-20 | Owner decisions: add-ons nata and/or jelly on any drink (FR-2, US-1); all variants seeded ₱49/₱59; server assigns order_no, kiosk keeps a local display number (TBL-8, API-1, Phase 4); ingredient count 18; Honey Lemon Yakult uses honey; Vercel Hobby noted in A9; rate limit marked best-effort. |
| 1.3 | 2026-12-21 | Phase 5 clarifications: API-2 `changed:false` carries the stock snapshot; API-1 contract details (bare success body, snapshot item price, duplicate-before-validation, per-order VALIDATION_ERROR, sales may take stock negative). Kiosk key check lives in `src/lib/api/kiosk-auth.ts` and the sync client in `src/lib/sync/engine.ts` (Phase 5 names `guards.ts` / `client.ts`). No migration needed: `order_no` BIGSERIAL, `settings.catalog_version` and `uq_movements_order_ingredient_reason` already exist. |
| 1.4 | 2026-12-21 | Phase 6 clarifications to API-5..14 (Doc 2 Section 3.3): route-level admin guard, response details, API-11 GET returns the QR for the preview, shop name changes bump `catalog_version` (TBL-12, POL note). Recharts added for the SCR-7 chart (already the chosen charting library in Doc 2 Section 2.4). No migration needed. |
| 1.5 | 2026-12-21 | Phases 7 and 8 as built: SEC-7 Origin rule detailed (Doc 2 Section 4.2); sync checks the kiosk key before the shared 60/min rate limit (API-1); FAIL-12 clock banner is kiosk only; coverage gate via `@vitest/coverage-v8` (`npm run test:coverage`). |

## 9. Links

- Palette source: https://github.com/Mr-Dbina/Lelelemon-Inventory-System
- Menu images: `699064497_*.jpg`, `739188040_*.jpg`, `739471309_*.jpg` in project root
