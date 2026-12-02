import bcrypt from "bcryptjs";
import { expect } from "vitest";
import type { ReceiptStatus, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { createReceipt, transitionReceipt } from "@/lib/receipts";
import { stockAt } from "@/lib/stock";

/** Empties every table and restarts ids, so each test starts from the same small world. */
export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await db.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

export const PASSWORD = "test-pass-123";

/**
 * The test world:
 * - stores S1, S2; garages G1, G2, G3. S1's garage order: G1, G2, G3. S2's: G2, G1, G3.
 * - users: admin, manager, assistant, cashier1 (S1), cashier2 (S2), warehouse1 (G1),
 *   warehouse2 (G2), loading, and an inactive cashier.
 * - products: chair P1 (100.00), table P2 (50.50), inactive P3 (10.00).
 * - stock: G1: P1 10, P2 5 · G2: P1 4, P2 20 · G3: nothing.
 */
export async function makeWorld() {
  await resetDb();
  const loc = (name: string, type: "STORE" | "GARAGE") => db.location.create({ data: { name, type } });
  const S1 = await loc("محل 1", "STORE");
  const S2 = await loc("محل 2", "STORE");
  const G1 = await loc("مخزن 1", "GARAGE");
  const G2 = await loc("مخزن 2", "GARAGE");
  const G3 = await loc("مخزن 3", "GARAGE");
  await db.storeGarage.createMany({
    data: [
      { storeId: S1.id, garageId: G1.id, rank: 1 },
      { storeId: S1.id, garageId: G2.id, rank: 2 },
      { storeId: S1.id, garageId: G3.id, rank: 3 },
      { storeId: S2.id, garageId: G2.id, rank: 1 },
      { storeId: S2.id, garageId: G1.id, rank: 2 },
    ],
  });

  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const user = (username: string, role: Role, locationId?: number, active = true) =>
    db.user.create({ data: { username, name: username, role, locationId, passwordHash, active } });
  const users = {
    admin: await user("admin", "ADMIN"),
    manager: await user("manager", "MANAGER"),
    assistant: await user("assistant", "ASSISTANT", S1.id),
    cashier1: await user("cashier1", "CASHIER", S1.id),
    cashier2: await user("cashier2", "CASHIER", S2.id),
    warehouse1: await user("warehouse1", "WAREHOUSE", G1.id),
    warehouse2: await user("warehouse2", "WAREHOUSE", G2.id),
    loading: await user("loading", "LOADING"),
    retired: await user("retired", "CASHIER", S1.id, false),
  };

  const factory = await db.factory.create({ data: { name: "مصنع النور" } });
  const product = (code: string, name: string, price: string, active = true) =>
    db.product.create({ data: { code, name, price, factoryId: factory.id, active } });
  const P1 = await product("CH-1", "كرسي", "100.00");
  const P2 = await product("TB-1", "ترابيزة", "50.50");
  const P3 = await product("OLD-1", "صنف قديم", "10.00", false);

  await db.stockMovement.createMany({
    data: [
      { productId: P1.id, locationId: G1.id, qty: 10, type: "STOCK_IN", userId: users.manager.id },
      { productId: P2.id, locationId: G1.id, qty: 5, type: "STOCK_IN", userId: users.manager.id },
      { productId: P1.id, locationId: G2.id, qty: 4, type: "STOCK_IN", userId: users.manager.id },
      { productId: P2.id, locationId: G2.id, qty: 20, type: "STOCK_IN", userId: users.manager.id },
    ],
  });

  return { S1, S2, G1, G2, G3, users, factory, P1, P2, P3 };
}

export type World = Awaited<ReturnType<typeof makeWorld>>;

/** Current stock of one product in one location. */
export async function stockOf(productId: number, locationId: number) {
  return (await stockAt(locationId, [productId])).get(productId) ?? 0;
}

/**
 * A receipt from S1 / G1, moved along the normal path up to `until`
 * (cashier1 pays, warehouse1 collects, loading loads).
 */
export async function receiptAt(
  w: World,
  until: ReceiptStatus,
  items: { productId: number; qty: number }[] = [
    { productId: w.P1.id, qty: 4 },
    { productId: w.P2.id, qty: 2 },
  ],
) {
  const r = await createReceipt({ storeId: w.S1.id, sourceLocationId: w.G1.id, items }, w.users.assistant.id);
  if (until === "PENDING_PAYMENT") return db.receipt.findUniqueOrThrow({ where: { id: r.id }, include: { items: true } });
  const steps: [ReceiptStatus, keyof World["users"], string?][] = [
    ["PAID", "cashier1"],
    ["COLLECTING", "warehouse1"],
    ["AT_LOADING", "warehouse1"],
  ];
  if (until === "LOADED") steps.push(["LOADED", "loading"]);
  if (until === "MISMATCH") steps.push(["MISMATCH", "loading", "ناقص كرسي"]);
  if (until === "CANCELLED") steps.splice(0, steps.length, ["CANCELLED", "cashier1", "المشتري لغى"]);
  for (const [to, who, note] of steps) {
    await transitionReceipt(r.id, to, w.users[who], note);
    if (to === until) break;
  }
  return db.receipt.findUniqueOrThrow({ where: { id: r.id }, include: { items: true } });
}

/** Expects a DomainError with this code (and optionally these details). */
export async function expectDomainError(promise: Promise<unknown>, code: string, detail?: Record<string, unknown>) {
  await expect(promise).rejects.toMatchObject(detail ? { code, detail: expect.objectContaining(detail) } : { code });
}
