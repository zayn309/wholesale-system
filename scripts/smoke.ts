/**
 * End-to-end check of the receipt rules against the dev database.
 * Run: npx tsx scripts/smoke.ts   (needs seeded data; creates test receipts)
 */
import { db } from "../src/lib/db";
import { correctReceipt, createReceipt, DomainError, transitionReceipt } from "../src/lib/receipts";
import { stockAt } from "../src/lib/stock";

let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra !== undefined ? `  (${JSON.stringify(extra)})` : ""}`);
  if (!ok) failures++;
}
async function expectError(label: string, code: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(label, false, "no error thrown");
  } catch (e) {
    check(label, e instanceof DomainError && e.code === code, e instanceof DomainError ? e.code : String(e));
  }
}

async function main() {
  const user = (u: string) => db.user.findUniqueOrThrow({ where: { username: u } });
  const [sales, cashier, garage, loading, manager] = await Promise.all(
    ["sales1", "cashier1", "garage1", "loading1", "manager"].map(user),
  );
  const store = await db.location.findFirstOrThrow({ where: { type: "STORE" } });
  const g = await db.location.findFirstOrThrow({ where: { type: "GARAGE" }, orderBy: { id: "asc" } });
  const [p1, p2] = await db.product.findMany({ orderBy: { code: "asc" }, take: 2 });
  const stock = async () => Object.fromEntries(await stockAt(g.id, [p1.id, p2.id]));
  const s0 = await stock();

  // 1. Generate → stock deducted, status pending, total right
  const r = await createReceipt(
    { storeId: store.id, sourceLocationId: g.id, items: [{ productId: p1.id, qty: 3 }, { productId: p2.id, qty: 2 }, { productId: p1.id, qty: 1 }] },
    sales.id,
  );
  const s1 = await stock();
  check("generate: status PENDING_PAYMENT", r.status === "PENDING_PAYMENT");
  check("generate: duplicate lines merged, stock p1 -4", s1[p1.id] === s0[p1.id] - 4, { before: s0[p1.id], after: s1[p1.id] });
  check("generate: stock p2 -2", s1[p2.id] === s0[p2.id] - 2);
  check("generate: total", r.total.equals(p1.price.mul(4).add(p2.price.mul(2))), r.total.toString());

  // 2. Permissions
  await expectError("assistant cannot mark paid", "notAllowed", () => transitionReceipt(r.id, "PAID", sales));
  await expectError("cashier cannot skip to LOADED", "notAllowed", () => transitionReceipt(r.id, "LOADED", cashier));

  // 3. Happy path
  await transitionReceipt(r.id, "PAID", cashier);
  const pay = await db.payment.findFirst({ where: { receiptId: r.id } });
  check("paid: payment recorded for full total", !!pay && pay.amount.equals(r.total));
  await transitionReceipt(r.id, "COLLECTING", garage);
  await transitionReceipt(r.id, "AT_LOADING", garage);
  await expectError("mismatch needs a note", "noteRequired", () => transitionReceipt(r.id, "MISMATCH", loading));
  await transitionReceipt(r.id, "MISMATCH", loading, "one carton short of P2");

  // 4. Correction: drop one P2, add one P1
  const fixed = await correctReceipt(
    r.id,
    { storeId: store.id, sourceLocationId: g.id, items: [{ productId: p1.id, qty: 5 }, { productId: p2.id, qty: 1 }] },
    cashier,
    "garage loaded wrong item",
  );
  const old = await db.receipt.findUniqueOrThrow({ where: { id: r.id } });
  const s2 = await stock();
  check("correct: old receipt VOIDED", old.status === "VOIDED");
  check("correct: new receipt AT_LOADING and linked", fixed.status === "AT_LOADING" && fixed.replacesId === r.id);
  check("correct: stock reflects new receipt only", s2[p1.id] === s0[p1.id] - 5 && s2[p2.id] === s0[p2.id] - 1, { s0, s2 });
  const diff = fixed.total.sub(r.total);
  const diffPay = await db.payment.findFirst({ where: { receiptId: fixed.id } });
  check(
    "correct: difference recorded",
    diff.isZero() ? !diffPay : !!diffPay && diffPay.amount.equals(diff.abs()) && diffPay.type === (diff.isPositive() ? "PAYMENT" : "REFUND"),
    { diff: diff.toString(), type: diffPay?.type },
  );
  await expectError("cannot correct a voided receipt", "notAllowed", () =>
    correctReceipt(r.id, { storeId: store.id, sourceLocationId: g.id, items: [{ productId: p1.id, qty: 1 }] }, cashier, "x"),
  );
  await transitionReceipt(fixed.id, "LOADED", loading);
  check("corrected receipt loads", (await db.receipt.findUniqueOrThrow({ where: { id: fixed.id } })).status === "LOADED");

  // 5. Cancellation returns stock
  const c = await createReceipt({ storeId: store.id, sourceLocationId: g.id, items: [{ productId: p2.id, qty: 7 }] }, sales.id);
  await expectError("cancel needs a reason", "noteRequired", () => transitionReceipt(c.id, "CANCELLED", cashier));
  await transitionReceipt(c.id, "CANCELLED", manager, "buyer left");
  const s3 = await stock();
  check("cancel: stock restored", s3[p2.id] === s2[p2.id]);

  // 6. Not enough stock
  await expectError("cannot sell more than in stock", "notEnoughStock", () =>
    createReceipt({ storeId: store.id, sourceLocationId: g.id, items: [{ productId: p1.id, qty: 999999 }] }, sales.id),
  );

  // 7. Two receipts at once for the last units: only one may succeed
  const avail = (await stock())[p2.id];
  const results = await Promise.allSettled([
    createReceipt({ storeId: store.id, sourceLocationId: g.id, items: [{ productId: p2.id, qty: avail }] }, sales.id),
    createReceipt({ storeId: store.id, sourceLocationId: g.id, items: [{ productId: p2.id, qty: avail }] }, sales.id),
  ]);
  const ok = results.filter((x) => x.status === "fulfilled") as PromiseFulfilledResult<{ id: number }>[];
  check("concurrent: exactly one succeeds", ok.length === 1, results.map((x) => x.status));
  check("concurrent: stock never negative", (await stock())[p2.id] >= 0);
  // put that stock back so the demo data stays usable
  for (const o of ok) await transitionReceipt(o.value.id, "CANCELLED", manager, "smoke test cleanup");

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
}

main().finally(() => db.$disconnect());
