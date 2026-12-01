import { db } from "./db";

/** Everything the receipt form needs: stores, garages, products and stock per garage. */
export async function receiptFormData() {
  const [locations, products, stock] = await Promise.all([
    db.location.findMany({ where: { active: true }, orderBy: { id: "asc" } }),
    db.product.findMany({ where: { active: true }, orderBy: { code: "asc" }, include: { factory: { select: { name: true } } } }),
    db.stockMovement.groupBy({ by: ["productId", "locationId"], _sum: { qty: true } }),
  ]);

  const stockMap: Record<string, number> = {};
  for (const s of stock) stockMap[`${s.productId}:${s.locationId}`] = s._sum.qty ?? 0;

  return {
    stores: locations.filter((l) => l.type === "STORE").map((l) => ({ id: l.id, name: l.name })),
    garages: locations.filter((l) => l.type === "GARAGE").map((l) => ({ id: l.id, name: l.name })),
    products: products.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      factory: p.factory.name,
      unit: p.unit,
      price: Number(p.price),
    })),
    stock: stockMap,
  };
}
