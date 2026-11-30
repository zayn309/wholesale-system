# Wholesaler Management System

A system for a wholesaler with 3 stores and several garages. It covers sales receipts, the cashier (الخزنة), warehouse collection, loading-area checks, returns, and inventory.

## Status
We're still **gathering requirements**. The code hasn't been scaffolded yet. See `docs/requirements.md`.

## Stack (decided 2026-11-30)
- Next.js (App Router, TypeScript) + PostgreSQL, one server on the LAN, and browsers on the 5 PCs.
- Bilingual Arabic (default, RTL) and English UI.

## Working rules
- Read `docs/requirements.md` before designing anything. Don't build on items marked 🟡 or ❓ without checking with the user.
- Project skills: `wholesale-domain` (business rules), `requirements-log` (how to capture requirements), `arabic-rtl-ui` (UI, i18n and receipt printing).
- Stock changes go through a movement ledger, and receipts are voided, never deleted (see `wholesale-domain`).
