import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createOrder, createReceipt } from "@/lib/receipts";
import { garageOrderFor, moveGarage } from "@/lib/garages";
import { expectDomainError, makeWorld, stockOf, type World } from "../fixtures";

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterAll(() => db.$disconnect());

describe("issuing a receipt", () => {
  it("prices the lines, deducts stock from the garage, and waits for the cashier", async () => {
    const r = await createReceipt(
      { storeId: w.S1.id, sourceLocationId: w.G1.id, buyerName: "حسن", items: [{ productId: w.P1.id, qty: 2 }, { productId: w.P2.id, qty: 3 }] },
      w.users.assistant.id,
    );
    expect(r.status).toBe("PENDING_PAYMENT");
    expect(r.total.toString()).toBe("351.5"); // 2 × 100 + 3 × 50.50
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(8);
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(2);
    expect(await stockOf(w.P1.id, w.G2.id)).toBe(4); // other garages untouched

    const items = await db.receiptItem.findMany({ where: { receiptId: r.id }, orderBy: { productId: "asc" } });
    expect(items.map((i) => [i.qty, i.unitPrice.toString(), i.lineTotal.toString()])).toEqual([[2, "100", "200"], [3, "50.5", "151.5"]]);
    const moves = await db.stockMovement.findMany({ where: { receiptId: r.id } });
    expect(moves.every((m) => m.type === "SALE" && m.qty < 0 && m.locationId === w.G1.id)).toBe(true);
    const events = await db.receiptEvent.findMany({ where: { receiptId: r.id } });
    expect(events.map((e) => e.toStatus)).toEqual(["PENDING_PAYMENT"]);
  });

  it("keeps the price at the time of sale when the product price changes later", async () => {
    const r = await createReceipt({ storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 1 }] }, w.users.assistant.id);
    await db.product.update({ where: { id: w.P1.id }, data: { price: "150.00" } });
    const item = await db.receiptItem.findFirstOrThrow({ where: { receiptId: r.id } });
    expect(item.unitPrice.toString()).toBe("100");
  });

  it("merges the same product entered twice into one line", async () => {
    const r = await createReceipt(
      { storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 2 }, { productId: w.P1.id, qty: 3 }] },
      w.users.assistant.id,
    );
    const items = await db.receiptItem.findMany({ where: { receiptId: r.id } });
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(5);
  });

  it("numbers receipts one after another", async () => {
    const input = { storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 1 }] };
    const a = await createReceipt(input, w.users.assistant.id);
    const b = await createReceipt(input, w.users.assistant.id);
    expect(b.number).toBe(a.number + 1);
  });

  it("refuses more than the garage has, and changes nothing", async () => {
    await expectDomainError(
      createReceipt({ storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 11 }] }, w.users.assistant.id),
      "notEnoughStock",
      { code: "CH-1", available: 10, requested: 11 },
    );
    expect(await db.receipt.count()).toBe(0);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(10);
  });

  it("refuses inactive products, a store used as a garage, a garage used as a store, and empty receipts", async () => {
    const base = { storeId: w.S1.id, sourceLocationId: w.G1.id };
    const uid = w.users.assistant.id;
    await expectDomainError(createReceipt({ ...base, items: [{ productId: w.P3.id, qty: 1 }] }, uid), "badProduct");
    await expectDomainError(createReceipt({ ...base, items: [{ productId: 99999, qty: 1 }] }, uid), "badProduct");
    await expectDomainError(createReceipt({ ...base, sourceLocationId: w.S2.id, items: [{ productId: w.P1.id, qty: 1 }] }, uid), "badSource");
    await expectDomainError(createReceipt({ ...base, storeId: w.G2.id, items: [{ productId: w.P1.id, qty: 1 }] }, uid), "badStore");
    await expectDomainError(createReceipt({ ...base, items: [] }, uid), "emptyReceipt");
  });

  it("refuses a garage that was switched off", async () => {
    await db.location.update({ where: { id: w.G1.id }, data: { active: false } });
    await expectDomainError(
      createReceipt({ storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 1 }] }, w.users.assistant.id),
      "badSource",
    );
  });

  it("two receipts at the same moment can't both take the last pieces", async () => {
    const input = { storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 6 }] };
    const results = await Promise.allSettled([
      createReceipt(input, w.users.assistant.id),
      createReceipt(input, w.users.manager.id),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "notEnoughStock" });
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(4);
  });
});

describe("an order: the system picks the garages", () => {
  const order = (storeId: number, items: { productId: number; qty: number }[]) =>
    createOrder({ storeId, items }, w.users.assistant.id);

  it("one receipt from the closest garage when it has everything", async () => {
    const rs = await order(w.S1.id, [{ productId: w.P1.id, qty: 3 }, { productId: w.P2.id, qty: 3 }]);
    expect(rs.map((r) => r.sourceLocationId)).toEqual([w.G1.id]);
  });

  it("one farther garage beats two receipts", async () => {
    const rs = await order(w.S1.id, [{ productId: w.P2.id, qty: 10 }]);
    expect(rs.map((r) => r.sourceLocationId)).toEqual([w.G2.id]);
    expect(await stockOf(w.P2.id, w.G2.id)).toBe(10);
  });

  it("splits one product over two garages: one receipt per garage, paid separately", async () => {
    const rs = await order(w.S1.id, [{ productId: w.P1.id, qty: 12 }]);
    expect(rs).toHaveLength(2);
    const lines = await db.receiptItem.findMany({ where: { receiptId: { in: rs.map((r) => r.id) } }, include: { receipt: true } });
    expect(lines.map((l) => [l.receipt.sourceLocationId, l.qty]).sort()).toEqual([[w.G1.id, 10], [w.G2.id, 2]].sort());
    expect(rs.every((r) => r.status === "PENDING_PAYMENT" && r.storeId === w.S1.id)).toBe(true);
    expect(await stockOf(w.P1.id, w.G1.id)).toBe(0);
    expect(await stockOf(w.P1.id, w.G2.id)).toBe(2);
  });

  it("follows each store's garage order", async () => {
    const rs = await order(w.S2.id, [{ productId: w.P1.id, qty: 1 }]); // S2: G2 first
    expect(rs[0].sourceLocationId).toBe(w.G2.id);
  });

  it("all or nothing: when the order can't be filled, no receipt is made", async () => {
    await expectDomainError(order(w.S1.id, [{ productId: w.P2.id, qty: 1 }, { productId: w.P1.id, qty: 20 }]), "notEnoughStock", {
      code: "CH-1",
      available: 14,
      requested: 20,
    });
    expect(await db.receipt.count()).toBe(0);
    expect(await stockOf(w.P2.id, w.G1.id)).toBe(5);
  });

  it("the admin can move a garage closer or farther; ends of the list stay put", async () => {
    await moveGarage(w.S1.id, w.G2.id, -1);
    expect(await garageOrderFor(w.S1.id)).toEqual([w.G2.id, w.G1.id, w.G3.id]);
    await moveGarage(w.S1.id, w.G2.id, -1); // already first
    expect(await garageOrderFor(w.S1.id)).toEqual([w.G2.id, w.G1.id, w.G3.id]);
    await moveGarage(w.S1.id, w.G3.id, 1); // already last
    expect(await garageOrderFor(w.S1.id)).toEqual([w.G2.id, w.G1.id, w.G3.id]);
  });
});
