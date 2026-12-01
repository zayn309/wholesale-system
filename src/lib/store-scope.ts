import type { CurrentUser } from "./auth";
import { db } from "./db";

/**
 * Which store a cashier's daily list and summary cover (2026-12-01):
 * a cashier only sees their own store; the manager and admin may pick one, or see all.
 * Returns storeId = undefined for "all stores".
 */
export async function storeScope(user: CurrentUser, requested: string | undefined) {
  const stores = await db.location.findMany({ where: { type: "STORE" }, orderBy: { id: "asc" } });
  if (user.role === "MANAGER" || user.role === "ADMIN") {
    const id = Number(requested);
    const picked = stores.find((s) => s.id === id);
    return { storeId: picked?.id, store: picked ?? null, stores, canPick: true };
  }
  // A cashier without a store sees nothing rather than every store.
  const own = stores.find((s) => s.id === user.locationId) ?? null;
  return { storeId: own?.id ?? -1, store: own, stores, canPick: false };
}
