import { Prisma, type Role } from "@prisma/client";
import { db } from "./db";
import { DomainError } from "./receipts";
import { lockProducts } from "./stock";
import { canSeeReceipt } from "./store-access";

/**
 * Buyer returns (docs/requirements.md, "Buyer returns"):
 * - only against a receipt that was loaded (the buyer has the goods);
 * - never more than was sold on that receipt, minus earlier returns;
 * - refund = the price paid on the receipt × quantity, in cash, recorded as a REFUND payment;
 * - intact items go back into the receipt's garage stock; damaged items never do
 *   (they wait for a factory claim).
 * Who: the cashier (own store) and the manager. Provisional, see requirements.
 */
export const RETURN_ROLES: Role[] = ["CASHIER", "MANAGER"];

export type NewReturnInput = {
  receiptId: number;
  reason: string;
  items: { productId: number; intact: number; damaged: number }[];
};

type Tx = Prisma.TransactionClient;
type ReturnUser = { id: number; role: Role; locationId?: number | null };

export function canReturn(user: { role: Role }) {
  return user.role === "ADMIN" || RETURN_ROLES.includes(user.role);
}

/** Quantity already returned per product on a receipt (intact + damaged). */
export async function returnedSoFar(receiptId: number, tx: Tx | typeof db = db) {
  const rows = await tx.returnItem.groupBy({
    by: ["productId"],
    where: { return: { receiptId } },
    _sum: { qty: true },
  });
  return new Map(rows.map((r) => [r.productId, r._sum.qty ?? 0]));
}

export async function createReturn(input: NewReturnInput, user: ReturnUser) {
  if (!canReturn(user)) throw new DomainError("notAllowed");
  const reason = input.reason.trim();
  if (!reason) throw new DomainError("noteRequired");
  const lines = input.items.filter((l) => l.intact > 0 || l.damaged > 0);
  if (lines.length === 0) throw new DomainError("emptyReturn");

  return db.$transaction(async (tx) => {
    // Lock the receipt so two returns on it can't both pass the quantity check.
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${input.receiptId} FOR UPDATE`;
    const receipt = await tx.receipt.findUnique({
      where: { id: input.receiptId },
      include: { items: { include: { product: { select: { code: true } } } } },
    });
    if (!receipt || !canSeeReceipt(user, receipt)) throw new DomainError("notFound");
    if (receipt.status !== "LOADED") throw new DomainError("returnNotLoaded");

    const already = await returnedSoFar(receipt.id, tx);
    const items: { productId: number; qty: number; condition: "INTACT" | "DAMAGED"; unitPrice: Prisma.Decimal; lineTotal: Prisma.Decimal }[] = [];
    for (const l of lines) {
      const sold = receipt.items.find((i) => i.productId === l.productId);
      if (!sold) throw new DomainError("badProduct");
      const max = sold.qty - (already.get(l.productId) ?? 0);
      if (l.intact + l.damaged > max) throw new DomainError("tooManyReturned", { code: sold.product.code, max });
      for (const [condition, qty] of [["INTACT", l.intact], ["DAMAGED", l.damaged]] as const) {
        if (qty > 0) items.push({ productId: l.productId, qty, condition, unitPrice: sold.unitPrice, lineTotal: sold.unitPrice.mul(qty) });
      }
    }
    const refundTotal = items.reduce((s, i) => s.add(i.lineTotal), new Prisma.Decimal(0));

    const intact = items.filter((i) => i.condition === "INTACT");
    await lockProducts(tx, [...new Set(intact.map((i) => i.productId))].sort((a, b) => a - b));

    const ret = await tx.return.create({
      data: { receiptId: receipt.id, reason, refundTotal, userId: user.id, items: { create: items } },
    });
    // Intact items back into the garage the receipt was taken from. Damaged items: no stock movement.
    if (intact.length > 0) {
      await tx.stockMovement.createMany({
        data: intact.map((i) => ({
          productId: i.productId,
          locationId: receipt.sourceLocationId,
          qty: i.qty,
          type: "RETURN_INTACT" as const,
          receiptId: receipt.id,
          returnId: ret.id,
          userId: user.id,
          note: reason,
        })),
      });
    }
    await tx.payment.create({
      data: { receiptId: receipt.id, returnId: ret.id, amount: refundTotal, type: "REFUND", userId: user.id },
    });
    return ret;
  });
}
