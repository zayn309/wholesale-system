import { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

/** Current quantity per product at one location (sum of movements). */
export async function stockAt(locationId: number, productIds: number[], tx: Tx = db) {
  const rows = await tx.stockMovement.groupBy({
    by: ["productId"],
    where: { locationId, productId: { in: productIds } },
    _sum: { qty: true },
  });
  const map = new Map<number, number>(productIds.map((id) => [id, 0]));
  for (const r of rows) map.set(r.productId, r._sum.qty ?? 0);
  return map;
}

/** Full stock table: product × location. */
export async function stockTable() {
  const [rows, products, locations] = await Promise.all([
    db.stockMovement.groupBy({ by: ["productId", "locationId"], _sum: { qty: true } }),
    db.product.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
    db.location.findMany({ where: { active: true, type: "GARAGE" }, orderBy: { id: "asc" } }),
  ]);
  const qty = new Map<string, number>();
  for (const r of rows) qty.set(`${r.productId}:${r.locationId}`, r._sum.qty ?? 0);
  return {
    locations,
    products: products.map((p) => ({
      ...p,
      perLocation: locations.map((l) => qty.get(`${p.id}:${l.id}`) ?? 0),
    })),
  };
}

/**
 * Locks the given products for this transaction so two receipts created at the
 * same moment cannot both take the last units.
 */
export async function lockProducts(tx: Tx, productIds: number[]) {
  if (productIds.length === 0) return;
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR UPDATE`;
}
