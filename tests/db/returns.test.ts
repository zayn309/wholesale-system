import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createReturn, returnedSoFar } from "@/lib/returns";
import { expectDomainError, makeWorld, receiptAt, stockOf, type World } from "../fixtures";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterAll(() => db.$disconnect());

describe("buyer returns", () => {
  it("intact goes back to the garage, damaged doesn't, and the buyer is refunded both", async () => {
    const r = await receiptAt(w, "LOADED"); // P1 × 4 @100, P2 × 2 @50.50 from G1; stock P1 6, P2 3
    const ret = await createReturn(
      { receiptId: r.id, reason: "مقاس غلط", items: [{ productId: w.P1.id, intact: 1, damaged: 0 }, { productId: w.P2.id, intact: 0, damaged: 1 }] },
      w.users.cashier1,
    );
    expect(ret.refundTotal.toString()).toBe("150.5");
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(7);
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(3); // damaged: never back into sellable stock

    const moves = await db.stockMovement.findMany({ where: { returnId: ret.id } });
    expect(moves.map((m) => [m.type, m.productId, m.qty, m.locationId])).toEqual([["RETURN_INTACT", w.P1.id, 1, w.G1.id]]);
    const pay = await db.payment.findUniqueOrThrow({ where: { returnId: ret.id } });
    expect([pay.type, pay.amount.toString(), pay.receiptId]).toEqual(["REFUND", "150.5", r.id]);

    const items = await db.returnItem.findMany({ where: { returnId: ret.id }, orderBy: { productId: "asc" } });
    expect(items.map((i) => [i.condition, i.qty, i.unitPrice.toString()])).toEqual([["INTACT", 1, "100"], ["DAMAGED", 1, "50.5"]]);
    // The receipt itself stays loaded.
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("LOADED");
  });

  it("refunds the price on the receipt, even if the price changed since", async () => {
    const r = await receiptAt(w, "LOADED");
    await db.product.update({ where: { id: w.P1.id }, data: { price: "300.00" } });
    const ret = await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 2, damaged: 0 }] }, w.users.cashier1);
    expect(ret.refundTotal.toString()).toBe("200");
  });

  it("intact and damaged of the same item in one return", async () => {
    const r = await receiptAt(w, "LOADED");
    await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 2, damaged: 1 }] }, w.users.cashier1);
    expect((await returnedSoFar(r.id)).get(w.P1.id)).toBe(3);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(8);
  });

  it("never more than was sold, counting earlier returns", async () => {
    const r = await receiptAt(w, "LOADED"); // 4 chairs
    await expectDomainError(
      createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 3, damaged: 2 }] }, w.users.cashier1),
      "tooManyReturned",
      { code: "CH-1", max: 4 },
    );
    await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 3, damaged: 0 }] }, w.users.cashier1);
    await expectDomainError(
      createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 2, damaged: 0 }] }, w.users.cashier1),
      "tooManyReturned",
      { max: 1 },
    );
    await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 0, damaged: 1 }] }, w.users.manager);
    // Total refunded never exceeds what was paid for those items.
    const refunds = await db.payment.findMany({ where: { receiptId: r.id, type: "REFUND" } });
    expect(refunds.reduce((s, p) => s + Number(p.amount), 0)).toBe(400);
  });

  it("two returns at the same moment can't both take the last pieces", async () => {
    const r = await receiptAt(w, "LOADED"); // 4 chairs
    const one = { receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 3, damaged: 0 }] };
    const results = await Promise.allSettled([createReturn(one, w.users.cashier1), createReturn(one, w.users.manager)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await returnedSoFar(r.id)).get(w.P1.id)).toBe(3);
  });

  it("returns are numbered one after another", async () => {
    const r = await receiptAt(w, "LOADED");
    const a = await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 1, damaged: 0 }] }, w.users.cashier1);
    const b = await createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 1, damaged: 0 }] }, w.users.cashier1);
    expect(b.number).toBe(a.number + 1);
  });

  it("only on a loaded receipt", async () => {
    for (const status of ["PENDING_PAYMENT", "PAID", "AT_LOADING", "MISMATCH", "CANCELLED"] as const) {
      const r = await receiptAt(w, status, [{ productId: w.P2.id, qty: 1 }]);
      await expectDomainError(
        createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P2.id, intact: 1, damaged: 0 }] }, w.users.manager),
        "returnNotLoaded",
      );
    }
    expect(await db.return.count()).toBe(0);
  });

  it("refuses: no reason, nothing chosen, an item not on the receipt", async () => {
    const r = await receiptAt(w, "LOADED");
    await expectDomainError(createReturn({ receiptId: r.id, reason: " ", items: [{ productId: w.P1.id, intact: 1, damaged: 0 }] }, w.users.cashier1), "noteRequired");
    await expectDomainError(createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 0, damaged: 0 }] }, w.users.cashier1), "emptyReturn");
    await expectDomainError(createReturn({ receiptId: r.id, reason: "x", items: [{ productId: w.P3.id, intact: 1, damaged: 0 }] }, w.users.cashier1), "badProduct");
    expect(await db.return.count()).toBe(0);
  });

  it("only the cashier of that store, the manager, or the admin", async () => {
    const r = await receiptAt(w, "LOADED"); // S1
    const one = { receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: 1, damaged: 0 }] };
    for (const who of ["assistant", "warehouse1", "loading"] as const) await expectDomainError(createReturn(one, w.users[who]), "notAllowed");
    await expectDomainError(createReturn(one, w.users.cashier2), "notFound");
    await createReturn(one, w.users.admin);
    expect(await db.return.count()).toBe(1);
  });
});
