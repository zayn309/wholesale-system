/**
 * End-to-end check of automatic garage picking (createOrder) against the dev database.
 * Run: npx tsx scripts/order-smoke.ts   (needs seeded data; creates test receipts)
 */
import { db } from "../src/lib/db";
import { createOrder, DomainError } from "../src/lib/receipts";
import { garageOrderFor } from "../src/lib/garages";
import { stockAt } from "../src/lib/stock";

let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra !== undefined ? `  (${JSON.stringify(extra)})` : ""}`);
  if (!ok) failures++;
}

async function main() {
  const sales = await db.user.findUniqueOrThrow({ where: { username: "sales1" } });
  const stores = await db.location.findMany({ where: { type: "STORE" }, orderBy: { id: "asc" } });
  const product = await db.product.findUniqueOrThrow({ where: { code: "HH-401" } }); // bucket: plenty of stock
  const other = await db.product.findUniqueOrThrow({ where: { code: "HH-403" } });

  for (const store of stores.slice(0, 2)) {
    const [closest] = await garageOrderFor(store.id);
    const [r] = await createOrder({ storeId: store.id, items: [{ productId: product.id, qty: 1 }] }, sales.id);
    check(`${store.name}: small order → one receipt from its closest garage`, r.sourceLocationId === closest, {
      got: r.sourceLocationId,
      closest,
    });
  }

  // More than the closest garage holds → split across two garages, one receipt each.
  const store = stores[0];
  const [g1, g2] = await garageOrderFor(store.id);
  const inG1 = (await stockAt(g1, [product.id])).get(product.id)!;
  const inG2 = (await stockAt(g2, [product.id])).get(product.id)!;
  const want = inG1 + 1;
  if (want > inG1 + inG2) throw new Error("test needs more stock in the second garage");
  const split = await createOrder({ storeId: store.id, items: [{ productId: product.id, qty: want }, { productId: other.id, qty: 1 }] }, sales.id);
  const items = await db.receiptItem.findMany({ where: { receiptId: { in: split.map((r) => r.id) }, productId: product.id } });
  check("split: two receipts", split.length === 2, split.length);
  check("split: one receipt per garage", new Set(split.map((r) => r.sourceLocationId)).size === 2);
  check("split: closest garage emptied first", items.find((i) => i.receiptId === split[0].id)?.qty === inG1, items.map((i) => i.qty));
  check("split: quantities add up", items.reduce((s, i) => s + i.qty, 0) === want);
  check("split: closest garage now empty for that item", (await stockAt(g1, [product.id])).get(product.id) === 0);

  // Not enough in all garages together → refused, nothing created, no stock taken.
  const before = await db.receipt.count();
  const total = (await stockAt(g1, [other.id])).get(other.id)! + (await stockAt(g2, [other.id])).get(other.id)!;
  try {
    await createOrder({ storeId: store.id, items: [{ productId: product.id, qty: 1 }, { productId: other.id, qty: total + 1 }] }, sales.id);
    check("shortage refused", false, "no error");
  } catch (e) {
    check("shortage refused", e instanceof DomainError && e.code === "notEnoughStock", e instanceof DomainError ? e.detail : String(e));
  }
  check("shortage: no receipt created", (await db.receipt.count()) === before);
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(async () => {
    await db.$disconnect();
    console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
    process.exit(failures ? 1 : 0);
  });
