# Wholesaler Management System

A system for a wholesaler with 3 stores and several garages. It covers sales receipts, the cashier (الخزنة), warehouse collection, loading-area checks, returns, and inventory.

## Status
First slice built: login and roles, generating receipts (with stock deduction), the cashier / warehouse / loading queues, printing, products, stock ledger, locations and users. Requirements are still being gathered. See `docs/requirements.md`, including the **Assumptions** section the build relies on.

## Commands
- `npm run dev`: dev server (http://localhost:3000)
- `npm run dev:https`: dev server over HTTPS, needed for phones to install the app full screen. Make the certificates first with `npm run cert -- <server-ip>` (writes git-ignored `.certs/`; each phone installs `.certs/ca.crt` once; never share `ca.key`). Before starting, `scripts/ensure-cert.mjs` checks the certificate against this PC's current addresses and renews it with the same CA if the network changed (phones need nothing), then prints the address to open
- `npm run build` then `npm run start:https`: production (5–10× faster than dev) behind HTTPS on port 3000, using `.certs/`; the app itself listens only on 127.0.0.1:3001 (`scripts/https-proxy.mjs`). For this PC and phone testing; the real server uses Caddy (`docs/setup.md`)
- `npm run db:migrate`: apply Prisma migrations (`prisma migrate dev`)
- `npm run db:seed`: demo data (needs `SEED_PASSWORD` in `.env`)
- `npm run admin:create -- <username> "<name>"`: create an admin account (for the real server, which has no demo data)
- `npm run typecheck` / `npm run lint`
- `npm test`: all tests (Vitest; `npm run test:watch` while working). `tests/unit/` need nothing; `tests/db/` run on a separate database `<db name>_test` (created and migrated automatically, wiped before each test, never the dev DB). Each test starts from `makeWorld()` in `tests/fixtures.ts`. Add a test with every new rule.
- `npm run screenshots`: retakes `docs/screenshots/` (README images and phone GIF) from a running app with headless Chrome/Edge, never submits anything. Env: `BASE_URL`, `ONLY=stock,shortages`, `GIF=0`, `CDP_PORT` (attach to a Chrome started with `--remote-debugging-port`)
- Other checks: `scripts/smoke.ts` and `scripts/order-smoke.ts` (against the dev DB; they create receipts), `scripts/check-pages.ts` (every page as each role; set `BASE_URL` for HTTPS)

## Code map
- `docs/setup.md`: installing on the client's server (HTTPS, backups, updates, phone setup). `docs/phone-setup-ar.md`: phone setup for staff, in Arabic.
- `prisma/schema.prisma`: data model. Stock is the `StockMovement` ledger. Receipt status is tracked in `ReceiptEvent`.
- `src/lib/receipts.ts`: domain logic: `createReceipt`, `TRANSITIONS` (who can move a receipt to which status), `transitionReceipt`.
- `src/lib/allocate.ts`: picks the garages for an order (fewest, closest first; pure function). `src/lib/garages.ts`: each store's garage order. `createOrder` in `receipts.ts` uses both.
- `src/app/actions.ts`: all server actions (validated with zod, role-checked).
- `src/app/(app)/…`: signed-in pages. `src/app/print/…`: printable receipt. `messages/ar.json`: all UI text.

## Stack (decided 2026-11-30)
- Next.js (App Router, TypeScript) + PostgreSQL, one server on the LAN, and browsers on the 5 PCs.
- Arabic-only UI, right-to-left (decided 2026-12-01; English was dropped). Assistants use phones (installable web app); the cashier and other roles use PCs.

## Working rules
- Read `docs/requirements.md` before designing anything. Don't build on items marked 🟡 or ❓ without checking with the user.
- Project skills: `wholesale-domain` (business rules), `requirements-log` (how to capture requirements), `arabic-rtl-ui` (UI, i18n and receipt printing), `frontend-design` (visual direction; `arabic-rtl-ui` wins on RTL, Arabic type and receipts).
- Stock changes go through a movement ledger, and receipts are voided, never deleted (see `wholesale-domain`).
