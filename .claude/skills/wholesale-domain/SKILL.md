---
name: wholesale-domain
description: Business rules and vocabulary of the wholesaler system (stores, garages, receipts, cashier/الخزنة, loading area, returns, factory claims, stock movements). Use before designing or changing any feature, data model, or screen in this project.
---

# Wholesale domain

The source of truth is `docs/requirements.md`. Read it first; this skill sets out the rules for applying it.

## Vocabulary
| Term | Meaning |
|------|---------|
| Store (محل) | One of 3 sales locations with **samples** only |
| Garage / warehouse (مخزن) | Where real stock is kept; several of them |
| Sales assistant | Walks with the buyer, enters the order on a PC |
| Receipt / invoice (فاتورة) | Created by the assistant; deducts stock when created |
| Cashier (الخزنة) | Prints, collects payment, stamps (legal paper stamp, not in the app) and signs the receipt |
| Warehouse staff | Collect the items listed on a paid receipt |
| Loading area | Re-checks the items against the receipt, then loads trucks |
| Correction | Voids a receipt and replaces it after a loading mismatch |
| Return | A buyer gives items back with the original receipt (intact or damaged) |
| Factory claim | A damaged item sent back to the factory for a refund or replacement |

## Modelling rules
1. **Stock is a ledger.** Never edit a quantity in place. Every change is a stock movement row (sale, cancel, correction, return-intact, return-damaged, factory-replacement, transfer, adjustment) with its location, receipt reference, user and timestamp. Current stock is the sum of the movements.
2. **Never delete receipts.** The paper is torn up, but the system *voids* the receipt and links it to its replacement (`replaces_receipt_id`).
3. Track the **receipt status** as a state machine: `draft → pending_payment → paid → collecting → at_loading → loaded`, with `cancelled` and `voided` branches. Check every transition against the user's role.
4. Every money action (payment, refund, correction difference) belongs to a cashier session or user, and refers to a receipt.
5. A refund can never be more than the amount paid on the original receipt minus earlier refunds.
6. Damaged returns go to a `damaged` stock state or location, never back to sellable stock.
7. Items marked 🟡 or ❓ in the requirements are **not settled**. Don't build on them silently. Ask the user, or keep the design easy to change and say so.
