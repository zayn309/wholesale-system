# Requirements — Wholesaler Management System

Status legend: ✅ confirmed · 🟡 provisional (owner said "I think"/"I guess") · ❓ open

## Business context
- ✅ One wholesaler, **3 stores** and **multiple garages** (warehouses) holding inventory.
- ✅ Stores display **samples** only; real stock is in the garages.
- ✅ **5 PCs** on site used to enter orders.

## 1. Sales flow
1. ✅ A buyer enters a store; a sales assistant walks with them through the samples and writes the order on paper.
2. ✅ The assistant enters the order on one of the PCs → the system **generates a receipt** (not printed yet).
3. ✅ Generating the receipt **deducts the quantities from inventory immediately** (before payment).
4. ✅ The receipt is sent to the **cashier department (الخزنة)**.
5. ✅ The cashier **prints** the receipt, **collects the money**, **stamps and signs** it as paid.
6. ✅ The paid receipt goes to the **warehouse/garage staff**, who collect the items listed on it.
7. ✅ The items go to the **loading area**, where staff **re-check them against the receipt** to catch garage mistakes.
8. ✅ Verified items are loaded onto trucks.

## 2. Loading-area mismatch
1. ✅ Loading area finds the items don't match the receipt.
2. ✅ A manager goes back to the warehouse to find the source of the error.
3. ✅ The cashier alters the receipt and prints a corrected one, takes back the old receipt, and calculates the money difference.
4. ✅ The money difference is applied to the new receipt; the old paper receipt is torn up.
5. ✅ The new receipt with the difference goes to the loading area and to the buyer.

## 3. Buyer returns
- 🟡 Refunds are paid **in cash through the cashier**.
- 🟡 Every return must reference the **original receipt number** (prevents refunding more than was paid).
- **Intact item** (buyer no longer wants it): ✅ goes back into warehouse stock → cash refund.
- **Damaged item**: ✅ recorded as damaged, not restocked → cash refund → sent back to the factory.
- 🟡 The factory either **refunds the wholesaler** or **sends a replacement**.

## 4. Cancellation
- ✅ An order can be cancelled. Details ❓ (stock must be restored since it was deducted at receipt generation).

## Open questions
- ❓ Factory claims: does the factory decide refund vs replacement, or the wholesaler each time? *(next question)*
- ❓ Cancellation flow: before/after payment? who approves? stock reversal.
- ❓ Mismatch correction: does the system auto-adjust stock when a receipt is corrected?
- ❓ Audit trail: keep a log of voided/corrected receipts and who approved them (paper copy is torn up).
- ❓ Should the manager's review be recorded on the corrected receipt?
- ❓ Which location's stock (which store/garage) is deducted when a receipt is generated?
- ❓ Is "sent to the cashier" a screen/queue in the system, or a physical handoff?
- ❓ Users & roles: assistant, cashier, warehouse staff, loading staff, manager — any others?

## Decisions log
| Date | Decision |
|------|----------|
| 2026-11-30 | Web app: Next.js (TypeScript) + PostgreSQL, one server, browsers on the PCs. |
| 2026-11-30 | UI in Arabic + English with RTL support. |
| 2026-11-30 | Private GitHub repo. |
