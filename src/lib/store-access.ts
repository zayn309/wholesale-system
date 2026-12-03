import type { Prisma, Role } from "@prisma/client";

/**
 * Who sees which receipts, by the location a user is assigned to (decided 2026-12-01):
 * - a cashier works for one store and only sees and acts on that store's receipts;
 * - warehouse staff work in one garage and only see and act on receipts taken from it
 *   (each receipt comes from exactly one garage).
 * Everyone else is not limited by location here: there is one loading area for all garages
 * (2026-12-02), so loading staff see every receipt.
 * A cashier or warehouse user with no location sees nothing rather than everything.
 */
type ScopedUser = { role: Role; locationId?: number | null };

/** Prisma filter for the receipts this user may see. */
export function receiptScopeFor(user: ScopedUser): Prisma.ReceiptWhereInput {
  if (user.role === "CASHIER") return { storeId: user.locationId ?? -1 };
  if (user.role === "WAREHOUSE") return { sourceLocationId: user.locationId ?? -1 };
  return {};
}

export function canSeeReceipt(user: ScopedUser, r: { storeId: number; sourceLocationId: number }) {
  if (user.role === "CASHIER") return user.locationId === r.storeId;
  if (user.role === "WAREHOUSE") return user.locationId === r.sourceLocationId;
  return true;
}

/** Only the cashier is tied to a store (used when a corrected receipt picks its store). */
export function canUseStore(user: ScopedUser, storeId: number) {
  return user.role !== "CASHIER" || user.locationId === storeId;
}
