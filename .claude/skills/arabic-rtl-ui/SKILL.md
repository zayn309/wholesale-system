---
name: arabic-rtl-ui
description: Conventions for the Arabic-only (RTL) Next.js UI and printed receipts (RTL layout, i18n, number/currency/date formatting, print CSS). Use when building any screen, component, or printable receipt in this project.
---

# Arabic UI

## i18n
- The system is **Arabic only** (decided 2026-12-01). There is no English UI and no English names on products, stores or garages.
- `next-intl` is kept with one locale, `ar`, so every label lives in `messages/ar.json` and wording can change without touching code.
- Every string the user sees goes through translations. Don't hard-code labels, even in the receipt template.
- `<html lang="ar" dir="rtl">` is fixed in the root layout.

## Layout
- Use only **logical** CSS: `ms-*`/`me-*`, `ps-*`/`pe-*`, `start`/`end`, `text-start`. Don't use `left`/`right`, `ml`/`mr` or `pl`/`pr`. Tailwind supports logical properties.
- Mirror icons that show direction (arrows, chevrons) in RTL. Don't mirror logos or numbers.
- Font: one that covers Arabic and Latin well, e.g. **Cairo** or **IBM Plex Sans Arabic** through `next/font`.

## Numbers, money, dates
- Format through `src/lib/format.ts` (`money`, `qty`, `dateTime`), which uses `ar-EG` with Western digits.
- Ask the user once whether Arabic mode should show Western digits (0-9) or Arabic-Indic digits (٠-٩). Many businesses prefer Western digits. Record the answer in `docs/requirements.md`.
- Keep money in the database as integers in the smallest unit, or as `numeric`. Never use floats.
- Mixed-direction strings (receipt numbers, phone numbers, product codes) go inside `<bdi>` or `dir="ltr"` spans.

## Printed receipts
- Use a dedicated print route with `@media print` CSS. Ask the user which printer the cashier uses (A4/A5 or 80mm thermal) and design for that size.
- A receipt shows: receipt number, issue date and time, store, garage, buyer if entered, items (code, name, qty, unit price, line total), total, and space for the cashier's signature and the legal stamp. Don't draw a digital "paid" stamp: the cashier uses the shop's legal stamp on paper. A cancelled or voided receipt says so in plain text. No staff names on the receipt: they stay internal (receipt history). Only the cashier prints.
- A corrected receipt shows **"replaces receipt #…"** and the money difference.
