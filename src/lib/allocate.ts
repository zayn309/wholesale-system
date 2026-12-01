/**
 * Decides which garages an order's stock comes from (requirements: "Which garage
 * the stock comes from").
 *
 * Rules:
 * 1. Use the fewest garages possible: one if any single garage can cover the
 *    whole order, otherwise two, and so on. Each garage used becomes one receipt.
 * 2. Among options with the same number of garages, prefer the store's garage
 *    order (closest first).
 * 3. A product may be split across garages (rare): it is taken from the chosen
 *    garages in the store's order.
 *
 * Pure function, no database: used by the server when creating receipts and by
 * the form to preview the split.
 */

export type Line = { productId: number; qty: number };
export type GarageAllocation = { garageId: number; lines: Line[] };
export type Shortage = { productId: number; requested: number; available: number };

export type AllocationResult =
  | { ok: true; receipts: GarageAllocation[] }
  | { ok: false; shortages: Shortage[] };

/**
 * @param lines        the order, one line per product (merged)
 * @param garageOrder  the store's garages, closest first
 * @param stockOf      available quantity of a product in a garage
 */
export function allocate(
  lines: Line[],
  garageOrder: number[],
  stockOf: (productId: number, garageId: number) => number,
): AllocationResult {
  const stock = (p: number, g: number) => Math.max(0, stockOf(p, g));

  // Not enough even with every garage together: report what's missing.
  const shortages = lines
    .map((l) => ({
      productId: l.productId,
      requested: l.qty,
      available: garageOrder.reduce((sum, g) => sum + stock(l.productId, g), 0),
    }))
    .filter((s) => s.available < s.requested);
  if (shortages.length) return { ok: false, shortages };
  if (lines.length === 0) return { ok: true, receipts: [] };

  for (let size = 1; size <= garageOrder.length; size++) {
    for (const garages of combinations(garageOrder, size)) {
      const covers = lines.every((l) => garages.reduce((sum, g) => sum + stock(l.productId, g), 0) >= l.qty);
      if (covers) return { ok: true, receipts: fill(lines, garages, stock) };
    }
  }
  // Unreachable: the full set of garages covers the order (checked above).
  return { ok: false, shortages: [] };
}

/** Takes each product from the chosen garages in order, as much as each has. */
function fill(lines: Line[], garages: number[], stock: (p: number, g: number) => number): GarageAllocation[] {
  const byGarage = new Map<number, Line[]>(garages.map((g) => [g, []]));
  for (const l of lines) {
    let left = l.qty;
    for (const g of garages) {
      if (left === 0) break;
      const take = Math.min(left, stock(l.productId, g));
      if (take > 0) {
        byGarage.get(g)!.push({ productId: l.productId, qty: take });
        left -= take;
      }
    }
  }
  // With the fewest garages, every one gets at least one line; filter anyway.
  return garages.map((g) => ({ garageId: g, lines: byGarage.get(g)! })).filter((r) => r.lines.length > 0);
}

/** All ways to pick `size` items, in order: earlier (closer) garages come first. */
function* combinations<T>(items: T[], size: number, start = 0): Generator<T[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let i = start; i <= items.length - size; i++) {
    for (const rest of combinations(items, size - 1, i + 1)) yield [items[i], ...rest];
  }
}
