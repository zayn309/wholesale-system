# Requirements — Wholesaler Management System

Status legend: ✅ confirmed · 🟡 provisional (owner said "I think"/"I guess") · ❓ open

## Business context
- ✅ One wholesaler, **3 stores** and **multiple garages** (warehouses) holding inventory.
- ✅ Stores display **samples** only; real stock is in the garages.
- ✅ **5 PCs** on site. They only use a browser; none of them runs the server.
- ✅ Devices by role: the **cashier (الخزنة) uses a PC**; **sales assistants use a phone** to create receipts while walking with the buyer, so creating a receipt must work as a phone app.
- ✅ Assistants' phones are a **mix of Android and iPhone**, so the app must work on both. Android needs HTTPS to install full screen (see open questions).
- ✅ The wholesaler **already has a server** on the **same local network** as the PCs. 🟡 It's probably **Linux**.
- 🟡 Today the server **only holds the data** (a database). The program runs on each PC, so the current system is probably a desktop app connected to a shared database.
- Plan: the new app and its database both run on that server, and the PCs use a browser. ❓ Whether we're allowed to install software on it.

## Users & roles *(confirmed 2026-12-01)*
- ✅ One login per person, with one role.
- ✅ **Sales assistant:** **only creates receipts**. Can't see the receipts list, other receipts, stock or printing. After issuing a receipt they get the receipt number and a fresh form.
- ✅ **Cashier (الخزنة):** cashier queue and all receipts; prints, marks paid, cancels unpaid receipts (with a reason), issues corrected receipts after a mismatch.
- ✅ **Warehouse:** warehouse queue; marks receipts collecting → sent to loading; can open a receipt (not print). Each warehouse user belongs to **one garage** and only sees and handles **that garage's receipts** (one receipt per garage). *(2026-12-01)*
- ✅ **Loading area:** loading queue; marks loaded or reports a mismatch (with a note); can open a receipt (not print). There is **one loading area for all garages**, so loading staff see and handle every garage's receipts. *(2026-12-02)*
- ✅ **Manager:** everything above, plus products, stock, and sending a mismatch back for re-checking. No settings. 🟡 *The client may change the manager's access later.*
- ✅ **Admin:** can do **everything**, including users, stores and garages.
- ✅ **Printing:** only the **cashier** prints receipts (and the admin). *(2026-12-01)*

## What the printed receipt shows *(2026-12-01)*
- ✅ Receipt number, **date and time it was issued**, store, garage, buyer (if entered), items with their **factory**, total, and space for the cashier's signature and legal stamp.
- ✅ **No staff names** (who issued, took payment, collected or loaded it). That stays internal, in the receipt's history in the system.

## Products
- ✅ Each product comes from **exactly one factory**. If the same item comes from two factories, it is **two different products** with two codes, because factories differ in price and quality. *(confirmed 2026-12-01)*
- ✅ The factory shows in the product search, and will be used for factory claims.

## 1. Sales flow
1. ✅ A buyer enters a store; a sales assistant walks with them through the samples and **enters the order on their phone** (replaces the paper order).
2. ✅ The phone order **generates a receipt** in the system (not printed yet).
3. ✅ Generating the receipt **deducts the quantities from inventory immediately** (before payment).
4. ✅ The receipt is sent to the **cashier department (الخزنة)**.
5. ✅ The cashier **prints** the receipt, **collects the money**, **stamps and signs** it as paid. The stamp is the shop's **legal stamp on paper**; the app shows no stamp of its own, only a box on the printout for it. *(2026-12-01)*
6. ✅ The paid receipt goes to the **warehouse/garage staff**, who collect the items listed on it.
7. ✅ The items go to the **loading area**, where staff **re-check them against the receipt** to catch garage mistakes.
8. ✅ Verified items are loaded onto trucks.

### Which garage the stock comes from *(2026-12-01, replaces assumption A1)*
- ✅ The assistant **does not choose** the garage. The system picks it.
- ✅ If one garage can cover the whole order, the order becomes **one receipt** from that garage.
- ✅ If not, the system splits the order into **one receipt per garage**, using the **fewest garages possible** (2, then 3, and so on).
- ✅ If several garages could cover the order alone, the one **closest to the store** is chosen. Each store has its own garage order, set once by the admin.
- ✅ One product line **can be split** across garages (e.g. 100 chairs = 60 from one garage + 40 from another). Possible but rare.
- ✅ When an order becomes several receipts, each receipt is **paid and printed separately** at the cashier, like separate orders. *(option B, 2026-12-01)*

## 2. Loading-area mismatch
1. ✅ Loading area finds the items don't match the receipt.
2. ✅ A manager goes back to the warehouse to find the source of the error.
3. ✅ The cashier alters the receipt and prints a corrected one, takes back the old receipt, and calculates the money difference.
4. ✅ The money difference is applied to the new receipt; the old paper receipt is torn up.
5. ✅ The new receipt with the difference goes to the loading area and to the buyer.

**When pieces are missing** *(2026-12-02)*:
- ✅ **The piece is in the garage:** the garage sends it to the loading area to complete the count. No corrected receipt, no money, no stock change. The receipt is sent back to loading by the general manager for now. 🟡 *Later: a loading-area manager (مدير منطقة التحميل) may do this instead; not built yet.*
- ✅ **The piece is not in the garage:** recorded as **عجز** (shortage). The cashier issues a corrected receipt for fewer pieces and refunds the buyer; while issuing it, the missing pieces are marked as عجز (ticked by default) and written off the garage's stock as a loss (`SHORTAGE` movement, linked to the old receipt and the cashier).
- ✅ The manager sees all عجز in one list (**العجز**): item, garage, pieces, value at the receipt's price, receipt, date, who recorded it.

## Cashier: receipts by day and daily summary *(2026-12-01)*
- ✅ The cashier views receipts **by date**; the list opens on **today**.
- ✅ A **daily summary** (فاتورة مجمعة) lists the day's money and a grand total, and can be printed.
- ✅ The grand total is the **cash taken in**: payments collected that day minus refunds paid out, including correction differences. Unpaid, cancelled and replaced receipts add nothing. It should match the drawer.
- ✅ Each cashier sees **only their own store**. The manager and admin can pick a store or see all stores.
- ✅ This applies everywhere for the cashier: the **cashier queue**, opening, printing, marking paid, cancelling and correcting a receipt. Another store's receipt shows as "not found". A corrected receipt stays in the same store. *(2026-12-01)*

## 3. Buyer returns
- 🟡 Refunds are paid **in cash through the cashier**.
- 🟡 Every return must reference the **original receipt number** (prevents refunding more than was paid).
- **Intact item** (buyer no longer wants it): ✅ goes back into warehouse stock → cash refund.
- **Damaged item**: ✅ recorded as damaged, not restocked → cash refund → sent back to the factory.
- 🟡 The factory either **refunds the wholesaler** or **sends a replacement**.

### How returns work in the build *(2026-12-01, provisional: see A9–A12)*
- A return is recorded **against the original receipt** and gets its own number (مرتجع #…). A receipt can have several returns, but never more of an item than was sold on it.
- The buyer is refunded **the price paid on the receipt** (not today's price), in cash. The refund shows in the cashier's daily summary as "مرتجع #…".
- **Intact** items go back into the stock of the **garage the receipt came from**. **Damaged** items are recorded on the return and **never** go back into sellable stock; they wait for the factory-claims work.

## 4. Cancellation
- ✅ An order can be cancelled. Details ❓ (stock must be restored since it was deducted at receipt generation).

## Open questions
- ❓ Server needs **HTTPS** on the shop network (a local certificate installed once on each phone) so Android phones install the app full screen. Over plain http it opens in a browser tab instead. A script for this is ready (`scripts/make-cert.sh`) and was tested on the dev PC on 2026-12-01. Tested on an Android phone: works with no warnings. Setup gotchas: on Android install it as a **CA certificate** (not Wi-Fi/network), then fully close and reopen Chrome.
- ❓ Phones: company phones or the assistants' own? Is there Wi-Fi across all 3 stores?
- ❓ Server: who manages it, and can we install Docker, or Node.js and PostgreSQL? Which database does it run today (SQL Server, MySQL, …)? Should the current products, stock, and customers be moved into the new system?
- ❓ Factory claims: does the factory decide refund vs replacement, or the wholesaler each time? *(next question)*
- ❓ Cancellation flow: before/after payment? who approves? stock reversal.
- ❓ Audit trail: keep a log of voided/corrected receipts and who approved them (paper copy is torn up).
- ❓ Should the manager's review be recorded on the corrected receipt?
- ❓ Which location's stock (which store/garage) is deducted when a receipt is generated?
- ❓ Is "sent to the cashier" a screen/queue in the system, or a physical handoff?

## Assumptions in the first build (confirm or correct with the client)
- **A2** A receipt **can't be generated** if the garage doesn't have enough stock (no negative stock).
- **A3** Numbers use **Western digits (0-9)**, and currency is **EGP (ج.م)**.
- **A4** Only an **unpaid** receipt can be cancelled (by the cashier or management, with a reason); the stock goes back to the garage. Cancelling after payment (refund) waits for the returns work.
- **A5** The loading area **reports a mismatch** with a note. The receipt then appears in the cashier queue. After management checks the garage, the cashier (or management) issues a **corrected receipt**: the old one is voided (kept in the system, marked "replaced by #…"), and the new one goes straight to the loading area as already paid. The system shows how much the buyer must pay or be refunded, and records it. A manager can also send the receipt back for re-checking without changes, for example when the garage just swapped the wrong item.
- **A8** When a receipt is corrected, the **stock is adjusted automatically**: the old receipt's items go back to the garage and the new receipt's items are deducted.
- **A9** Returns are recorded by the **cashier** (own store only) or the **manager**.
- **A10** Returns are only accepted on a receipt that was **loaded** (the buyer has the goods). No time limit yet.
- **A11** Intact returned items go back to the **same garage** the receipt came from.
- **A12** Damaged returned items are kept out of stock with no location yet; where they're physically kept waits for the client's answer. No printed return slip yet.
- **A7** Receipts print on **A4/A5** from the browser until we know the cashier's printer.

## Decisions log
| Date | Decision |
|------|----------|
| 2026-11-30 | Web app: Next.js (TypeScript) + PostgreSQL, one server, browsers on the PCs. |
| 2026-11-30 | ~~UI in Arabic + English with RTL support.~~ Replaced 2026-12-01. |
| 2026-11-30 | Private GitHub repo. |
| 2026-12-01 | Assistants use phones: receipt creation is an **installable web app** (PWA, home-screen icon), not a store app. The phone order replaces the paper order. |
| 2026-12-01 | Products have an **Arabic name only** (English product name dropped). |
| 2026-12-01 | The whole system is **Arabic only** (RTL): no English UI, no English names for products, stores or garages. |
| 2026-12-01 | Products have a **factory** (new Factory table). The receipt search matches code, name or factory and shows the factory under each result. Demo data is now plastics (chairs, tables, household). |
| 2026-12-01 | The system picks the garages for an order: fewest garages, closest to the store first (each store has a garage order set by the admin), one receipt per garage, an item may be split. Receipts from one order are paid and printed separately. |
| 2026-12-01 | Days are counted in **Egypt time (Africa/Cairo)**. A receipt belongs to the day it was issued; a payment or refund belongs to the day it was recorded. Searching by number or buyer looks across all dates. |
| 2026-12-02 | Loading mismatch: staff type the count **found** per item; the note (item, code, factory, wanted vs found, short/extra) is written automatically, and the counts are also saved as data. The corrected receipt starts from those counts; the cashier sees what changed and reviews before issuing. Not printed on the buyer's receipt. |
| 2026-12-02 | **One loading area for all garages.** Loading staff see and handle every garage's receipts (no change to the build). |
| 2026-12-02 | **عجز (shortage):** a piece missing at loading that the garage has goes to loading to complete the count; one it doesn't have is recorded as عجز by the cashier on the corrected receipt (buyer refunded) and written off the garage's stock (`SHORTAGE` movement). Manager has an **العجز** list. A loading-area manager role is kept in mind for later, not built. |
