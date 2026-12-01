import { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

/**
 * A store's garages, closest first: the ranked ones (set by the admin), then any
 * active garage without a rank, in id order. Inactive garages are left out.
 */
export function orderGarages(activeGarageIds: number[], ranks: { garageId: number; rank: number }[]) {
  const active = new Set(activeGarageIds);
  const ranked = [...ranks].sort((a, b) => a.rank - b.rank).map((r) => r.garageId).filter((id) => active.has(id));
  const rankedSet = new Set(ranked);
  return [...ranked, ...activeGarageIds.filter((id) => !rankedSet.has(id))];
}

/** Garage order for every store: { storeId: [garageId, …] }. */
export async function garageOrders(tx: Tx = db) {
  const [locations, ranks] = await Promise.all([
    tx.location.findMany({ where: { active: true }, orderBy: { id: "asc" }, select: { id: true, type: true } }),
    tx.storeGarage.findMany(),
  ]);
  const garageIds = locations.filter((l) => l.type === "GARAGE").map((l) => l.id);
  const result: Record<number, number[]> = {};
  for (const store of locations.filter((l) => l.type === "STORE")) {
    result[store.id] = orderGarages(garageIds, ranks.filter((r) => r.storeId === store.id));
  }
  return result;
}

/** One store's garage order. */
export async function garageOrderFor(storeId: number, tx: Tx = db) {
  const [garages, ranks] = await Promise.all([
    tx.location.findMany({ where: { type: "GARAGE", active: true }, orderBy: { id: "asc" }, select: { id: true } }),
    tx.storeGarage.findMany({ where: { storeId } }),
  ]);
  return orderGarages(garages.map((g) => g.id), ranks);
}

/** Moves a garage one place closer (-1) or farther (+1) in a store's order. */
export async function moveGarage(storeId: number, garageId: number, direction: -1 | 1) {
  await db.$transaction(async (tx) => {
    const order = await garageOrderFor(storeId, tx);
    const i = order.indexOf(garageId);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    // Store the whole order, so new garages keep their place too.
    await tx.storeGarage.deleteMany({ where: { storeId } });
    await tx.storeGarage.createMany({ data: order.map((id, k) => ({ storeId, garageId: id, rank: k + 1 })) });
  });
}
