import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { correctReceipt } from "@/lib/receipts";
import { expectDomainError, makeWorld, receiptAt, stockOf, type World } from "../fixtures";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterAll(() => db.$disconnect());

/** The corrected receipt: S1 / G1 with these items. */
const input = (w: World, p1: number, p2 = 2) => ({
  storeId: w.S1.id,
  sourceLocationId: w.G1.id,
  items: [{ productId: w.P1.id, qty: p1 }, ...(p2 ? [{ productId: w.P2.id, qty: p2 }] : [])],
});

describe("corrected receipt after a loading mismatch", () => {
  it("one chair short: old receipt voided, one chair back in stock, refund for one chair", async () => {
    const old = await receiptAt(w, "MISMATCH"); // P1 × 4, P2 × 2 = 501.00; stock P1 at G1: 10 → 6
    const fresh = await correctReceipt(old.id, input(w, 3), w.users.cashier1, "الكرسي الرابع مش موجود");

    const voided = await db.receipt.findUniqueOrThrow({ where: { id: old.id }, include: { replacedBy: true } });
    expect(voided.status).toBe("VOIDED");
    expect(voided.replacedBy?.id).toBe(fresh.id);

    expect(fresh.status).toBe("AT_LOADING");
    expect(fresh.replacesId).toBe(old.id);
    expect(fresh.total.toString()).toBe("401");
    expect(fresh.previousTotal?.toString()).toBe("501");
    expect(fresh.paidById).toBe(w.users.cashier1.id);
    expect(fresh.collectedById).toBe(w.users.warehouse1.id); // carried over from the old receipt

    // Net stock change = the difference: 6 → 7.
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(7);
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(3);
    const ledger = await db.stockMovement.findMany({ where: { receiptId: { in: [old.id, fresh.id] }, productId: w.P1.id }, orderBy: { id: "asc" } });
    expect(ledger.map((m) => `${m.type}:${m.qty}`)).toEqual(["SALE:-4", "SALE_REVERSAL:4", "SALE:-3"]);

    const money = await db.payment.findMany({ where: { receiptId: fresh.id } });
    expect(money.map((p) => [p.type, p.amount.toString()])).toEqual([["REFUND", "100"]]);
  });

  it("an extra piece: the buyer pays the difference", async () => {
    const old = await receiptAt(w, "MISMATCH");
    const fresh = await correctReceipt(old.id, input(w, 5), w.users.manager, "قطعة زيادة");
    const money = await db.payment.findMany({ where: { receiptId: fresh.id } });
    expect(money.map((p) => [p.type, p.amount.toString()])).toEqual([["PAYMENT", "100"]]);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(5);
  });

  it("same total: no money moves", async () => {
    const old = await receiptAt(w, "MISMATCH");
    const fresh = await correctReceipt(old.id, input(w, 4), w.users.cashier1, "صنف مبدّل");
    expect(await db.payment.count({ where: { receiptId: fresh.id } })).toBe(0);
  });

  it("an item removed completely goes fully back to stock", async () => {
    const old = await receiptAt(w, "MISMATCH");
    await correctReceipt(old.id, input(w, 4, 0), w.users.cashier1, "الترابيزة مش موجودة");
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(5);
  });

  it("the old receipt's items count as available again", async () => {
    // The receipt took all 10 chairs; correcting it to 10 again must still work.
    const old = await receiptAt(w, "MISMATCH", [{ productId: w.P1.id, qty: 10 }]);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(0);
    await correctReceipt(old.id, input(w, 10, 0), w.users.cashier1, "تبديل");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(0);
  });

  it("all or nothing: if the new receipt fails, the old one stays as it was", async () => {
    const old = await receiptAt(w, "MISMATCH");
    await expectDomainError(correctReceipt(old.id, input(w, 50), w.users.cashier1, "x"), "notEnoughStock");
    expect((await db.receipt.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("MISMATCH");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6);
    expect(await db.receipt.count()).toBe(1);
  });

  it("only for a receipt in mismatch, by the cashier or manager, with a reason", async () => {
    const loaded = await receiptAt(w, "LOADED");
    await expectDomainError(correctReceipt(loaded.id, input(w, 3), w.users.cashier1, "x"), "notAllowed");
    const old = await receiptAt(w, "MISMATCH");
    await expectDomainError(correctReceipt(old.id, input(w, 3), w.users.warehouse1, "x"), "notAllowed");
    await expectDomainError(correctReceipt(old.id, input(w, 3), w.users.loading, "x"), "notAllowed");
    await expectDomainError(correctReceipt(old.id, input(w, 3), w.users.cashier1, "  "), "noteRequired");
  });

  it("a cashier corrects only their own store's receipt, and can't move it to another store", async () => {
    const old = await receiptAt(w, "MISMATCH"); // S1
    await expectDomainError(correctReceipt(old.id, input(w, 3), w.users.cashier2, "x"), "notFound");
    await expectDomainError(correctReceipt(old.id, { ...input(w, 3), storeId: w.S2.id }, w.users.cashier1, "x"), "badStore");
  });

  it("عجز: the missing chair isn't in the garage, so it's written off instead of coming back to stock", async () => {
    const old = await receiptAt(w, "MISMATCH"); // P1 × 4; stock P1 at G1: 6
    const fresh = await correctReceipt(old.id, input(w, 3), w.users.cashier1, "الكرسي الرابع مش موجود", [{ productId: w.P1.id, qty: 1 }]);
    // Without عجز the stock would show 7; the 7th chair doesn't exist.
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6);
    const short = await db.stockMovement.findMany({ where: { type: "SHORTAGE" } });
    expect(short.map((m) => [m.productId, m.locationId, m.qty, m.receiptId, m.userId, m.note])).toEqual([
      [w.P1.id, w.G1.id, -1, old.id, w.users.cashier1.id, "الكرسي الرابع مش موجود"],
    ]);
    // The buyer is still refunded for the chair they don't get.
    const money = await db.payment.findMany({ where: { receiptId: fresh.id } });
    expect(money.map((p) => [p.type, p.amount.toString()])).toEqual([["REFUND", "100"]]);
  });

  it("عجز can cover part of what was taken off, and several items", async () => {
    const old = await receiptAt(w, "MISMATCH"); // P1 × 4, P2 × 2
    await correctReceipt(old.id, input(w, 2, 0), w.users.manager, "ناقص", [
      { productId: w.P1.id, qty: 1 }, // 2 removed, only 1 missing; the other went back on the shelf
      { productId: w.P2.id, qty: 2 },
    ]);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(7); // 6 + 2 back − 1 عجز
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(3); // 3 + 2 back − 2 عجز
  });

  it("عجز can't be more than the correction took off, or for an item not on the receipt", async () => {
    const old = await receiptAt(w, "MISMATCH", [{ productId: w.P1.id, qty: 4 }]);
    await expectDomainError(
      correctReceipt(old.id, input(w, 3, 0), w.users.cashier1, "x", [{ productId: w.P1.id, qty: 2 }]),
      "tooMuchShortage",
      { code: "CH-1", max: 1 },
    );
    await expectDomainError(
      correctReceipt(old.id, input(w, 4, 0), w.users.cashier1, "x", [{ productId: w.P1.id, qty: 1 }]),
      "tooMuchShortage",
      { max: 0 },
    );
    await expectDomainError(
      correctReceipt(old.id, input(w, 3, 0), w.users.cashier1, "x", [{ productId: w.P2.id, qty: 1 }]),
      "badProduct",
    );
    await expectDomainError(correctReceipt(old.id, input(w, 3, 0), w.users.cashier1, "x", [{ productId: w.P1.id, qty: 0 }]), "invalid");
    // Nothing happened: the receipt is still waiting for its correction.
    expect((await db.receipt.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("MISMATCH");
    expect(await db.stockMovement.count({ where: { type: "SHORTAGE" } })).toBe(0);
  });

  it("moving the corrected receipt to another garage lets the whole old quantity be عجز", async () => {
    const old = await receiptAt(w, "MISMATCH", [{ productId: w.P1.id, qty: 4 }]);
    await correctReceipt(old.id, { storeId: w.S1.id, sourceLocationId: w.G2.id, items: [{ productId: w.P1.id, qty: 4 }] }, w.users.manager, "x", [
      { productId: w.P1.id, qty: 4 },
    ]);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6); // G1 never had them
    expect(await stockOf(w.P1.id, w.G2.id)).toBe(0); // taken from G2 instead
  });

  it("can't be corrected twice", async () => {
    const old = await receiptAt(w, "MISMATCH");
    await correctReceipt(old.id, input(w, 3), w.users.cashier1, "x");
    await expectDomainError(correctReceipt(old.id, input(w, 3), w.users.cashier1, "x"), "notAllowed");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(7);
  });
});
