/**
 * Checks the garage-picking rules (src/lib/allocate.ts). No database needed.
 * Run: npx tsx scripts/allocate-test.ts
 */
import { allocate, type AllocationResult } from "../src/lib/allocate";

let failures = 0;
function check(label: string, ok: boolean, got?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `  got: ${JSON.stringify(got)}`}`);
  if (!ok) failures++;
}

// Garages: 1 = closest to the store, then 2, then 3.
const ORDER = [1, 2, 3];
const stockFrom = (table: Record<string, number>) => (p: number, g: number) => table[`${p}:${g}`] ?? 0;
const shape = (r: AllocationResult) =>
  r.ok ? r.receipts.map((x) => `${x.garageId}[${x.lines.map((l) => `${l.productId}x${l.qty}`).join(",")}]`).join(" ") : "SHORT";

// 1. One garage covers everything → one receipt from the closest such garage.
{
  const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER,
    stockFrom({ "10:1": 9, "11:1": 9, "10:2": 9, "11:2": 9 }));
  check("closest garage that covers all wins", shape(r) === "1[10x5,11x2]", shape(r));
}
// 2. The closest garage can't, but a farther one can → still one receipt.
{
  const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER,
    stockFrom({ "10:1": 9, "11:1": 0, "10:3": 5, "11:3": 2 }));
  check("one farther garage beats two receipts", shape(r) === "3[10x5,11x2]", shape(r));
}
// 3. No single garage → two receipts, each product from where it is.
{
  const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 2 }], ORDER,
    stockFrom({ "10:1": 5, "11:2": 2 }));
  check("split by product into two receipts", shape(r) === "1[10x5] 2[11x2]", shape(r));
}
// 4. One product split across garages (the rare case).
{
  const r = allocate([{ productId: 10, qty: 100 }], ORDER, stockFrom({ "10:1": 60, "10:2": 40 }));
  check("100 chairs = 60 + 40", shape(r) === "1[10x60] 2[10x40]", shape(r));
}
// 5. Of two possible pairs, the one with closer garages wins.
{
  const r = allocate([{ productId: 10, qty: 5 }, { productId: 11, qty: 5 }], ORDER,
    stockFrom({ "10:1": 5, "11:2": 5, "11:3": 5 }));
  check("closer pair preferred", shape(r) === "1[10x5] 2[11x5]", shape(r));
}
// 6. Fewest receipts even if that skips the closest garage.
{
  // Closest garage has product 10 only; garage 3 has both. One receipt from 3 beats two.
  const r = allocate([{ productId: 10, qty: 3 }, { productId: 11, qty: 3 }], ORDER,
    stockFrom({ "10:1": 3, "11:2": 3, "10:3": 3, "11:3": 3 }));
  check("fewest receipts beats closest", shape(r) === "3[10x3,11x3]", shape(r));
}
// 7. Three garages needed.
{
  const r = allocate([{ productId: 10, qty: 1 }, { productId: 11, qty: 1 }, { productId: 12, qty: 1 }], ORDER,
    stockFrom({ "10:1": 1, "11:2": 1, "12:3": 1 }));
  check("three receipts when needed", shape(r) === "1[10x1] 2[11x1] 3[12x1]", shape(r));
}
// 8. Not enough in all garages together → refused, with what's missing.
{
  const r = allocate([{ productId: 10, qty: 50 }, { productId: 11, qty: 1 }], ORDER, stockFrom({ "10:1": 20, "10:2": 20, "11:1": 1 }));
  check("shortage reported", !r.ok && r.shortages.length === 1 && r.shortages[0].available === 40, r);
}
// 9. Negative stock (shouldn't happen) is treated as zero.
{
  const r = allocate([{ productId: 10, qty: 5 }], ORDER, stockFrom({ "10:1": -3, "10:2": 5 }));
  check("negative stock ignored", shape(r) === "2[10x5]", shape(r));
}
// 10. A different store's order changes which garage is "closest".
{
  const r = allocate([{ productId: 10, qty: 5 }], [2, 1, 3], stockFrom({ "10:1": 9, "10:2": 9 }));
  check("store order respected", shape(r) === "2[10x5]", shape(r));
}

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
