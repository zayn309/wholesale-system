import { describe, expect, it } from "vitest";
import { allocate, type AllocationResult } from "@/lib/allocate";
import { orderGarages } from "@/lib/garages";

// Garages: 1 = closest to the store, then 2, then 3.
const ORDER = [1, 2, 3];
const stockFrom = (table: Record<string, number>) => (p: number, g: number) => table[`${p}:${g}`] ?? 0;
/** "1[10x5,11x2] 2[12x1]": garage[product x qty, …] per receipt. */
const shape = (r: AllocationResult) =>
  r.ok ? r.receipts.map((x) => `${x.garageId}[${x.lines.map((l) => `${l.productId}x${l.qty}`).join(",")}]`).join(" ") : "SHORT";

describe("allocate: which garages an order comes from", () => {
  it("takes everything from the closest garage that has it all", () => {
    const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER,
      stockFrom({ "10:1": 9, "11:1": 9, "10:2": 9, "11:2": 9 }));
    expect(shape(r)).toBe("1[10x5,11x2]");
  });

  it("prefers one farther garage over two receipts", () => {
    const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER,
      stockFrom({ "10:1": 9, "11:1": 0, "10:3": 5, "11:3": 2 }));
    expect(shape(r)).toBe("3[10x5,11x2]");
  });

  it("splits by product into two receipts when no garage has everything", () => {
    const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER, stockFrom({ "10:1": 5, "11:2": 2 }));
    expect(shape(r)).toBe("1[10x5] 2[11x2]");
  });

  it("splits one product across garages, closest first (100 = 60 + 40)", () => {
    const r = allocate([{ productId: 10, qty: 100 }], ORDER, stockFrom({ "10:1": 60, "10:2": 40 }));
    expect(shape(r)).toBe("1[10x60] 2[10x40]");
  });

  it("picks the closer pair when two pairs would work", () => {
    const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 5 }], ORDER,
      stockFrom({ "10:1": 5, "11:2": 5, "11:3": 5 }));
    expect(shape(r)).toBe("1[10x5] 2[11x5]");
  });

  it("uses the fewest receipts even if that skips the closest garage", () => {
    const r = allocate([{ productId: 10, qty: 3 }, { productId: 11, qty: 3 }], ORDER,
      stockFrom({ "10:1": 3, "11:2": 3, "10:3": 3, "11:3": 3 }));
    expect(shape(r)).toBe("3[10x3,11x3]");
  });

  it("uses three garages when it has to", () => {
    const r = allocate([{ productId: 10, qty: 1 }, { productId: 11, qty: 1 }, { productId: 12, qty: 1 }], ORDER,
      stockFrom({ "10:1": 1, "11:2": 1, "12:3": 1 }));
    expect(shape(r)).toBe("1[10x1] 2[11x1] 3[12x1]");
  });

  it("refuses when all garages together don't have enough, saying what's missing", () => {
    const r = allocate([{ productId: 10, qty: 50 }, { productId: 11, qty: 1 }], ORDER,
      stockFrom({ "10:1": 20, "10:2": 20, "11:1": 1 }));
    expect(r).toEqual({ ok: false, shortages: [{ productId: 10, requested: 50, available: 40 }] });
  });

  it("treats negative stock as zero", () => {
    const r = allocate([{ productId: 10, qty: 5 }], ORDER, stockFrom({ "10:1": -3, "10:2": 5 }));
    expect(shape(r)).toBe("2[10x5]");
  });

  it("follows each store's own garage order", () => {
    const r = allocate([{ productId: 10, qty: 5 }], [2, 1, 3], stockFrom({ "10:1": 9, "10:2": 9 }));
    expect(shape(r)).toBe("2[10x5]");
  });

  it("returns no receipts for an empty order", () => {
    expect(allocate([], ORDER, stockFrom({}))).toEqual({ ok: true, receipts: [] });
  });

  it("refuses everything when there are no garages", () => {
    expect(allocate([{ productId: 10, qty: 1 }], [], stockFrom({})).ok).toBe(false);
  });
});

describe("orderGarages: a store's garages, closest first", () => {
  it("puts ranked garages first, then the rest in id order", () => {
    expect(orderGarages([1, 2, 3, 4], [{ garageId: 3, rank: 1 }, { garageId: 1, rank: 2 }])).toEqual([3, 1, 2, 4]);
  });

  it("leaves out inactive garages even if ranked", () => {
    expect(orderGarages([1, 2], [{ garageId: 5, rank: 1 }, { garageId: 2, rank: 2 }])).toEqual([2, 1]);
  });

  it("sorts by rank, not by the order the ranks arrive in", () => {
    expect(orderGarages([1, 2, 3], [{ garageId: 1, rank: 3 }, { garageId: 2, rank: 1 }, { garageId: 3, rank: 2 }])).toEqual([2, 3, 1]);
  });
});
