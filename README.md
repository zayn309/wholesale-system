# Wholesaler Management System

A web app for a wholesaler with **3 stores** and **several garages** (warehouses). It covers the whole life of a sale: the sales assistant builds the order on a phone, the cashier (الخزنة) takes the money and prints the receipt, the garage collects the items, the loading area checks them, and the manager follows stock, shortages (عجز) and returns.

The interface is **Arabic only, right to left**. It runs on one server on the shop's network; the PCs and phones only use a browser, and phones can install it as an app (full screen, home-screen icon).

<p align="center">
  <img src="docs/screenshots/phone-new-receipt.gif" width="300" alt="Building a receipt on a phone">
</p>

## How a sale moves

```
 Assistant (phone)      Cashier (PC)         Garage                Loading area
 ───────────────        ─────────────        ──────────            ─────────────
 builds the order  ──►  prints, takes   ──►  collects the     ──►  re-checks against
 stock is reserved      the money            items                 the receipt
 (one receipt per                                                    │
  garage, picked                                                     ├─ all there ──► loaded
  automatically)                                                     └─ mismatch ──► cashier issues a
                                                                         corrected receipt (refund /
                                                                         extra payment, عجز recorded)
```

Receipt status: `PENDING_PAYMENT → PAID → COLLECTING → AT_LOADING → LOADED`, with `MISMATCH`, `CANCELLED` and `VOIDED` branches. Receipts are never deleted: a corrected receipt replaces the old one, which stays in the system as voided.

## Features

| Role | What they do |
|------|--------------|
| **Sales assistant** (phone) | Search products by code, name or factory, add quantities and issue the order. The system picks the garages: fewest garages, closest to the store first, one receipt per garage. |
| **Cashier** (الخزنة) | Cashier queue for their store, print receipts, mark paid, cancel unpaid receipts, issue corrected receipts after a loading mismatch, record returns, receipts by day and a printable daily summary that matches the drawer. |
| **Garage** | Queue of paid receipts for their garage only; mark collecting, then send to loading. |
| **Loading area** | One loading area for all garages. Mark loaded, or report a mismatch by typing the count found per item; the note (item, code, factory, wanted vs found) is written automatically. |
| **Manager** | Everything above, plus stock, products, the shortages list (العجز) and sending a mismatch back for re-checking. |
| **Admin** | Everything, plus users, stores and garages (and each store's garage order). |

Business rules that hold everywhere:

- **Stock is a ledger.** Every change (sale, cancel, correction, return, shortage) is a movement row with its garage, receipt and user. Current stock is the sum.
- **No negative stock.** A receipt can't be issued for more than the garages hold.
- **Refunds never exceed what was paid** on the receipt, and damaged returns never go back to sellable stock.
- **عجز (shortage):** a piece missing at loading that the garage doesn't have is written off on the corrected receipt, and the buyer is refunded. The manager sees all of them in one list.
- **Each cashier sees only their own store**; each garage user only their garage's receipts.

## Screenshots

| | |
|---|---|
| **Phone: new receipt**<br><img src="docs/screenshots/phone-new-receipt.png" width="260"> | **Phone: sign in**<br><img src="docs/screenshots/phone-login.png" width="260"> |
| **Cashier queue**<br><img src="docs/screenshots/cashier-queue.png" width="420"> | **Receipts by day**<br><img src="docs/screenshots/receipts-by-day.png" width="420"> |
| **Printed receipt**<br><img src="docs/screenshots/printed-receipt.png" width="420"> | **Daily summary**<br><img src="docs/screenshots/daily-summary.png" width="420"> |
| **Garage queue**<br><img src="docs/screenshots/warehouse-queue.png" width="420"> | **Loading queue**<br><img src="docs/screenshots/loading-queue.png" width="420"> |
| **Mismatch reported at loading**<br><img src="docs/screenshots/mismatch-receipt.png" width="420"> | **Corrected receipt, pre-filled from the loading counts**<br><img src="docs/screenshots/corrected-receipt-form.png" width="420"> |
| **Stock**<br><img src="docs/screenshots/stock.png" width="420"> | **Shortages (العجز)**<br><img src="docs/screenshots/shortages.png" width="420"> |
| **Products**<br><img src="docs/screenshots/products.png" width="420"> | **Users**<br><img src="docs/screenshots/users.png" width="420"> |

Screenshots are taken from the demo data with `npm run screenshots` (see below).

## Tech stack

- **Next.js 15** (App Router, server actions, TypeScript), **React 19**, **Tailwind CSS** with logical (RTL-safe) properties
- **PostgreSQL** with **Prisma**
- **next-intl** (all text in `messages/ar.json`), Egypt time (Africa/Cairo) for days
- Sessions: signed cookies (`jose`), passwords hashed with `bcryptjs`, input checked with `zod`
- Tests: **Vitest**, with database tests on a separate `_test` database

## Getting started

Needs **Node.js 20+** and **PostgreSQL**.

```bash
npm install
cp .env.example .env          # then fill in DATABASE_URL, SESSION_SECRET (32+ chars), SEED_PASSWORD
npm run db:migrate            # create the tables
npm run db:seed               # demo stores, garages, products and one user per role
npm run dev                   # http://localhost:3000
```

Sign in with a demo user (`admin`, `manager`, `sales1`, `cashier1`, `garage1`, `loading1`) and the `SEED_PASSWORD` from `.env`.

### On phones (HTTPS)

Phones need HTTPS to install the app full screen. Once:

```bash
npm run cert -- <this PC's IP>      # makes a private CA and certificate in .certs/ (never commit or share ca.key)
```

Install `.certs/ca.crt` on each phone once (steps in [docs/phone-setup-ar.md](docs/phone-setup-ar.md)). Then:

```bash
npm run dev:https
```

Before starting, `scripts/ensure-cert.mjs` checks the certificate against the PC's current addresses. If the network changed (another Wi-Fi, a phone hotspot), it renews the certificate with the same CA, so phones need nothing, and it prints the address to open, for example:

```
[cert] Open on the phone:
         https://192.168.100.10:3000
         https://zayn.local:3000
```

For a faster, production-like run on one PC: `npm run build`, then `npm run start:https`. For the real shop server (Caddy, backups, updates), see [docs/setup.md](docs/setup.md).

## Commands

| Command | What it does |
|---------|--------------|
| `npm run dev` / `npm run dev:https` | Dev server over http / https |
| `npm run build` then `npm run start:https` | Production build behind HTTPS |
| `npm run db:migrate` / `npm run db:deploy` | Apply migrations (dev / server) |
| `npm run db:seed` | Demo data |
| `npm run admin:create -- <username> "<name>"` | Create an admin on a server without demo data |
| `npm test` / `npm run test:watch` | All tests |
| `npm run typecheck` / `npm run lint` | Type and lint checks |
| `npm run screenshots` | Retake the README screenshots and phone GIF (app must be running; needs Chrome or Edge, and ffmpeg for the GIF) |

## Tests

`npm test` runs everything with Vitest.

- `tests/unit/`: pure logic (garage allocation, day boundaries in Cairo time, access rules, sessions). Needs nothing.
- `tests/db/`: the business rules against a real database: issuing, every status step, cancelling, corrections and عجز, returns and refunds, and the server actions (roles, bad input). They run on a separate database named `<your db>_test`, created and migrated automatically and wiped before each test, never the dev database.

When a business rule changes, its tests change in the same commit.

## Project layout

```
prisma/schema.prisma          data model (StockMovement ledger, ReceiptEvent history)
src/lib/receipts.ts           domain logic: issuing, status steps, corrections, returns
src/lib/allocate.ts           picks the garages for an order (pure function)
src/app/actions.ts            all server actions (zod-validated, role-checked)
src/app/(app)/…               signed-in pages
src/app/print/…               printable receipt
messages/ar.json              all UI text
scripts/                      certificates, HTTPS proxy, screenshots, smoke checks
tests/                        unit and database tests
docs/requirements.md          what the client asked for, with open questions and decisions
docs/setup.md                 installing on the shop's server
```

## Status

The core flow is built and tested: issuing, cashier, garage, loading, mismatch and corrected receipts, عجز, returns, stock and the daily summary. Open questions for the client (the server, cancelling after payment, return details, printers) are in [docs/client-questions.txt](docs/client-questions.txt), and everything agreed so far is in [docs/requirements.md](docs/requirements.md).
