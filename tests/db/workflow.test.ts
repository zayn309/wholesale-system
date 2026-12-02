import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { transitionReceipt } from "@/lib/receipts";
import { receiptScopeFor } from "@/lib/store-access";
import { storeScope } from "@/lib/store-scope";
import { expectDomainError, makeWorld, receiptAt, stockOf, type World } from "../fixtures";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterAll(() => db.$disconnect());

describe("the normal path: cashier → garage → loading", () => {
  it("each step records who did it, and paying records the money", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    await transitionReceipt(r.id, "PAID", w.users.cashier1);
    const pay = await db.payment.findMany({ where: { receiptId: r.id } });
    expect(pay.map((p) => [p.type, p.amount.toString(), p.userId])).toEqual([["PAYMENT", "501", w.users.cashier1.id]]);

    await transitionReceipt(r.id, "COLLECTING", w.users.warehouse1);
    await transitionReceipt(r.id, "AT_LOADING", w.users.warehouse1);
    await transitionReceipt(r.id, "LOADED", w.users.loading);

    const done = await db.receipt.findUniqueOrThrow({ where: { id: r.id } });
    expect(done.status).toBe("LOADED");
    expect([done.paidById, done.collectedById, done.loadedById]).toEqual([w.users.cashier1.id, w.users.warehouse1.id, w.users.loading.id]);
    expect(done.paidAt && done.collectedAt && done.loadedAt).toBeTruthy();
    const events = await db.receiptEvent.findMany({ where: { receiptId: r.id }, orderBy: { id: "asc" } });
    expect(events.map((e) => e.toStatus)).toEqual(["PENDING_PAYMENT", "PAID", "COLLECTING", "AT_LOADING", "LOADED"]);
    // Stock was deducted once, when the receipt was issued: the steps don't move it.
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6);
  });

  it("refuses a step from the wrong role or out of order", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    await expectDomainError(transitionReceipt(r.id, "PAID", w.users.assistant), "notAllowed");
    await expectDomainError(transitionReceipt(r.id, "PAID", w.users.warehouse1), "notAllowed");
    await expectDomainError(transitionReceipt(r.id, "LOADED", w.users.loading), "notAllowed");
    await expectDomainError(transitionReceipt(r.id, "COLLECTING", w.users.warehouse1), "notAllowed");
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("PENDING_PAYMENT");
    expect(await db.payment.count()).toBe(0);
  });

  it("can't pay twice", async () => {
    const r = await receiptAt(w, "PAID");
    await expectDomainError(transitionReceipt(r.id, "PAID", w.users.cashier1), "notAllowed");
    expect(await db.payment.count()).toBe(1);
  });

  it("two cashiers pressing 'paid' at once record one payment", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    const results = await Promise.allSettled([
      transitionReceipt(r.id, "PAID", w.users.cashier1),
      transitionReceipt(r.id, "PAID", w.users.manager),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.payment.count()).toBe(1);
  });

  it("the admin may do any step", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    for (const to of ["PAID", "COLLECTING", "AT_LOADING", "LOADED"] as const) await transitionReceipt(r.id, to, w.users.admin);
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("LOADED");
  });

  it("an unknown receipt is not found", async () => {
    await expectDomainError(transitionReceipt(999999, "PAID", w.users.cashier1), "notFound");
  });
});

describe("cancelling", () => {
  it("needs a reason, and puts the items back in the garage", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6);
    await expectDomainError(transitionReceipt(r.id, "CANCELLED", w.users.cashier1, "   "), "noteRequired");
    await transitionReceipt(r.id, "CANCELLED", w.users.cashier1, "المشتري لغى");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(10);
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(5);
    const back = await db.stockMovement.findMany({ where: { receiptId: r.id, type: "SALE_REVERSAL" } });
    expect(back).toHaveLength(2);
    expect(await db.payment.count()).toBe(0);
  });

  it("is not possible once paid", async () => {
    const r = await receiptAt(w, "PAID");
    await expectDomainError(transitionReceipt(r.id, "CANCELLED", w.users.cashier1, "سبب"), "notAllowed");
  });
});

describe("own store, own garage", () => {
  it("a cashier can't act on another store's receipt", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT"); // store S1
    await expectDomainError(transitionReceipt(r.id, "PAID", w.users.cashier2), "notFound");
    await expectDomainError(transitionReceipt(r.id, "CANCELLED", w.users.cashier2, "x"), "notFound");
  });

  it("garage staff can't act on another garage's receipt", async () => {
    const r = await receiptAt(w, "PAID"); // garage G1
    await expectDomainError(transitionReceipt(r.id, "COLLECTING", w.users.warehouse2), "notFound");
  });

  it("lists: a cashier gets their store, garage staff their garage", async () => {
    await receiptAt(w, "PAID"); // S1 / G1
    const other = await db.receipt.create({
      data: { storeId: w.S2.id, sourceLocationId: w.G2.id, total: "1", createdById: w.users.manager.id, status: "PAID" },
    });
    const ids = async (user: { role: "CASHIER" | "WAREHOUSE"; locationId: number | null }) =>
      (await db.receipt.findMany({ where: receiptScopeFor(user) })).map((r) => r.id);
    expect(await ids(w.users.cashier2 as never)).toEqual([other.id]);
    expect(await ids(w.users.warehouse2 as never)).toEqual([other.id]);
    expect(await ids(w.users.cashier1 as never)).not.toContain(other.id);
  });

  it("daily summary scope: cashier = own store; manager picks or sees all", async () => {
    const asUser = (u: World["users"][keyof World["users"]]) => ({ ...u, username: u.username });
    expect((await storeScope(asUser(w.users.cashier1), String(w.S2.id))).storeId).toBe(w.S1.id); // can't pick another
    expect((await storeScope(asUser(w.users.manager), String(w.S2.id))).storeId).toBe(w.S2.id);
    expect((await storeScope(asUser(w.users.manager), undefined)).storeId).toBeUndefined();
    expect((await storeScope(asUser(w.users.manager), "999")).storeId).toBeUndefined();
    const noStore = await db.user.update({ where: { id: w.users.cashier2.id }, data: { locationId: null } });
    expect((await storeScope(noStore, undefined)).storeId).toBe(-1);
  });
});

describe("loading mismatch", () => {
  it("needs a note, and saves what was found for every item", async () => {
    const r = await receiptAt(w, "AT_LOADING"); // P1 × 4, P2 × 2
    await expectDomainError(transitionReceipt(r.id, "MISMATCH", w.users.loading, ""), "noteRequired");
    await transitionReceipt(r.id, "MISMATCH", w.users.loading, "ناقص كرسي", { [w.P1.id]: 3 });
    const ev = await db.receiptEvent.findFirstOrThrow({ where: { receiptId: r.id, toStatus: "MISMATCH" } });
    expect(ev.note).toBe("ناقص كرسي");
    // Items not mentioned count as what the receipt says.
    expect(ev.counts).toEqual({ [w.P1.id]: 3, [w.P2.id]: 2 });
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("MISMATCH");
    // Reporting a mismatch doesn't move stock; the correction does.
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(6);
  });

  it("refuses counts for items not on the receipt, or impossible numbers", async () => {
    const r = await receiptAt(w, "AT_LOADING");
    await expectDomainError(transitionReceipt(r.id, "MISMATCH", w.users.loading, "x", { 999999: 1 }), "badProduct");
    await expectDomainError(transitionReceipt(r.id, "MISMATCH", w.users.loading, "x", { [w.P1.id]: -1 }), "invalid");
    await expectDomainError(transitionReceipt(r.id, "MISMATCH", w.users.loading, "x", { [w.P1.id]: 1.5 }), "invalid");
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("AT_LOADING");
  });

  it("an old-style mismatch without counts still works", async () => {
    const r = await receiptAt(w, "MISMATCH");
    const ev = await db.receiptEvent.findFirstOrThrow({ where: { receiptId: r.id, toStatus: "MISMATCH" } });
    expect(ev.counts).toBeNull();
  });

  it("counts are only kept for a mismatch", async () => {
    const r = await receiptAt(w, "AT_LOADING");
    await transitionReceipt(r.id, "LOADED", w.users.loading, undefined, { [w.P1.id]: 1 });
    const ev = await db.receiptEvent.findFirstOrThrow({ where: { receiptId: r.id, toStatus: "LOADED" } });
    expect(ev.counts).toBeNull();
  });

  it("only a manager sends it back to loading, with a reason", async () => {
    const r = await receiptAt(w, "MISMATCH");
    await expectDomainError(transitionReceipt(r.id, "AT_LOADING", w.users.cashier1, "تم"), "notAllowed");
    await expectDomainError(transitionReceipt(r.id, "AT_LOADING", w.users.loading, "تم"), "notAllowed");
    await expectDomainError(transitionReceipt(r.id, "AT_LOADING", w.users.manager), "noteRequired");
    await transitionReceipt(r.id, "AT_LOADING", w.users.manager, "المخزن بدّل الصنف");
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("AT_LOADING");
  });
});
