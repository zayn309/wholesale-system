import { Prisma, type ReceiptStatus, type Role } from "@prisma/client";
import { db } from "./db";
import { lockProducts, stockAt } from "./stock";
import { allocate } from "./allocate";
import { garageOrderFor } from "./garages";
import { canSeeReceipt, canUseStore } from "./store-access";

export class DomainError extends Error {
  constructor(public code: string, public detail?: Record<string, string | number>) {
    super(code);
  }
}

/**
 * Who may move a receipt from one status to another.
 * ADMIN may do everything (checked separately).
 */
export const TRANSITIONS: Record<string, { to: ReceiptStatus; roles: Role[]; needsNote?: boolean }[]> = {
  PENDING_PAYMENT: [
    { to: "PAID", roles: ["CASHIER", "MANAGER"] },
    { to: "CANCELLED", roles: ["CASHIER", "MANAGER"], needsNote: true },
  ],
  PAID: [{ to: "COLLECTING", roles: ["WAREHOUSE", "MANAGER"] }],
  COLLECTING: [{ to: "AT_LOADING", roles: ["WAREHOUSE", "MANAGER"] }],
  AT_LOADING: [
    { to: "LOADED", roles: ["LOADING", "MANAGER"] },
    { to: "MISMATCH", roles: ["LOADING", "MANAGER"], needsNote: true },
  ],
  // The full correction flow (new receipt, money difference) comes later.
  // For now a manager can send the receipt back to the loading check once fixed.
  MISMATCH: [{ to: "AT_LOADING", roles: ["MANAGER"], needsNote: true }],
};

export function allowedTransitions(status: ReceiptStatus, role: Role) {
  return (TRANSITIONS[status] ?? []).filter((t) => role === "ADMIN" || t.roles.includes(role));
}

export type NewReceiptInput = {
  storeId: number;
  sourceLocationId: number;
  buyerName?: string;
  buyerPhone?: string;
  note?: string;
  items: { productId: number; qty: number }[];
};

type Tx = Prisma.TransactionClient;

function mergeLines(items: { productId: number; qty: number }[]) {
  const merged = new Map<number, number>();
  for (const it of items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.qty);
  const lines = [...merged].map(([productId, qty]) => ({ productId, qty }));
  if (lines.length === 0) throw new DomainError("emptyReceipt");
  return lines;
}

/**
 * Validates store, garage, products and stock, then prices the lines.
 * Call inside a transaction after any stock that should count as available
 * (e.g. a voided receipt's items) has been put back.
 */
async function priceLines(tx: Tx, input: NewReceiptInput, lines: { productId: number; qty: number }[]) {
  const productIds = lines.map((l) => l.productId);
  const [products, source, store] = await Promise.all([
    tx.product.findMany({ where: { id: { in: productIds }, active: true } }),
    tx.location.findFirst({ where: { id: input.sourceLocationId, type: "GARAGE", active: true } }),
    tx.location.findFirst({ where: { id: input.storeId, type: "STORE", active: true } }),
  ]);
  if (!source) throw new DomainError("badSource");
  if (!store) throw new DomainError("badStore");
  if (products.length !== productIds.length) throw new DomainError("badProduct");

  const stock = await stockAt(source.id, productIds, tx);
  const byId = new Map(products.map((p) => [p.id, p]));
  let total = new Prisma.Decimal(0);
  const items = lines.map((l) => {
    const p = byId.get(l.productId)!;
    const available = stock.get(p.id) ?? 0;
    if (available < l.qty) {
      throw new DomainError("notEnoughStock", { code: p.code, available, requested: l.qty });
    }
    const lineTotal = p.price.mul(l.qty);
    total = total.add(lineTotal);
    return { productId: p.id, qty: l.qty, unitPrice: p.price, lineTotal };
  });
  return { store, source, items, total };
}

function saleMovements(
  items: { productId: number; qty: number }[],
  locationId: number,
  receiptId: number,
  userId: number,
) {
  return items.map((i) => ({
    productId: i.productId,
    locationId,
    qty: -i.qty,
    type: "SALE" as const,
    receiptId,
    userId,
  }));
}

/** Inside a transaction: prices the lines, creates the receipt and deducts its stock. */
async function insertReceipt(tx: Tx, input: NewReceiptInput, lines: { productId: number; qty: number }[], userId: number) {
  const { store, source, items, total } = await priceLines(tx, input, lines);
  const receipt = await tx.receipt.create({
      data: {
        storeId: store.id,
        sourceLocationId: source.id,
        buyerName: input.buyerName || null,
        buyerPhone: input.buyerPhone || null,
        note: input.note || null,
        total,
        createdById: userId,
        items: { create: items },
        events: { create: { toStatus: "PENDING_PAYMENT", userId } },
      },
    });
  await tx.stockMovement.createMany({ data: saleMovements(items, source.id, receipt.id, userId) });
  return receipt;
}

/** Generates a receipt from a given garage and deducts its items, in one transaction. */
export async function createReceipt(input: NewReceiptInput, userId: number) {
  const lines = mergeLines(input.items);
  return db.$transaction(async (tx) => {
    await lockProducts(tx, lines.map((l) => l.productId));
    return insertReceipt(tx, input, lines, userId);
  });
}

export type NewOrderInput = Omit<NewReceiptInput, "sourceLocationId">;

/**
 * The assistant's order. The system picks the garages (src/lib/allocate.ts): the
 * fewest possible, closest to the store first, one receipt per garage. Each
 * receipt is paid and printed on its own (option B). All or nothing: either every
 * receipt is created, or none.
 */
export async function createOrder(input: NewOrderInput, userId: number) {
  const lines = mergeLines(input.items);
  const productIds = lines.map((l) => l.productId);

  return db.$transaction(async (tx) => {
    await lockProducts(tx, productIds);
    const garages = await garageOrderFor(input.storeId, tx);
    if (garages.length === 0) throw new DomainError("badSource");

    const rows = await tx.stockMovement.groupBy({
      by: ["productId", "locationId"],
      where: { productId: { in: productIds }, locationId: { in: garages } },
      _sum: { qty: true },
    });
    const stock = new Map(rows.map((r) => [`${r.productId}:${r.locationId}`, r._sum.qty ?? 0]));
    const plan = allocate(lines, garages, (p, g) => stock.get(`${p}:${g}`) ?? 0);

    if (!plan.ok) {
      const s = plan.shortages[0];
      const product = await tx.product.findUnique({ where: { id: s.productId } });
      if (!product) throw new DomainError("badProduct");
      throw new DomainError("notEnoughStock", { code: product.code, available: s.available, requested: s.requested });
    }

    const receipts = [];
    for (const part of plan.receipts) {
      receipts.push(await insertReceipt(tx, { ...input, sourceLocationId: part.garageId }, part.lines, userId));
    }
    return receipts;
  });
}

export const CORRECT_ROLES: Role[] = ["CASHIER", "MANAGER"];

/**
 * Loading-area mismatch → the cashier issues a corrected receipt.
 * In one transaction: the old receipt is voided and its stock put back, the new
 * receipt is created (already paid, waiting at loading), its stock is deducted,
 * and the money difference is recorded as a payment or a refund.
 * Assumption A8: stock is adjusted automatically.
 */
export async function correctReceipt(
  oldId: number,
  input: NewReceiptInput,
  user: { id: number; role: Role; locationId?: number | null },
  reason: string,
  /**
   * عجز (2026-12-02): pieces the loading area found missing that the garage doesn't have
   * (if the garage had them, they'd have been sent to loading instead of correcting).
   * Taken off the old receipt's garage as a loss. At most what the correction removed.
   */
  shortages: { productId: number; qty: number }[] = [],
) {
  if (user.role !== "ADMIN" && !CORRECT_ROLES.includes(user.role)) throw new DomainError("notAllowed");
  if (!reason.trim()) throw new DomainError("noteRequired");
  const lines = mergeLines(input.items);

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${oldId} FOR UPDATE`;
    const old = await tx.receipt.findUnique({ where: { id: oldId }, include: { items: true } });
    // A cashier only corrects their own store's receipts, and the new one stays in that store.
    if (!old || !canSeeReceipt(user, old)) throw new DomainError("notFound");
    if (old.status !== "MISMATCH") throw new DomainError("notAllowed");
    if (!canUseStore(user, input.storeId)) throw new DomainError("badStore");

    const productIds = [...new Set([...lines.map((l) => l.productId), ...old.items.map((i) => i.productId)])];
    await lockProducts(tx, productIds);

    // A shortage can't be more than the correction took off that item in that garage.
    const missing = new Map<number, number>();
    for (const s of shortages) {
      if (!Number.isInteger(s.qty) || s.qty <= 0) throw new DomainError("invalid");
      missing.set(s.productId, (missing.get(s.productId) ?? 0) + s.qty);
    }
    for (const [productId, qty] of missing) {
      const was = old.items.find((i) => i.productId === productId);
      if (!was) throw new DomainError("badProduct");
      const now = input.sourceLocationId === old.sourceLocationId ? (lines.find((l) => l.productId === productId)?.qty ?? 0) : 0;
      const max = Math.max(0, was.qty - now);
      if (qty > max) {
        const p = await tx.product.findUnique({ where: { id: productId }, select: { code: true } });
        throw new DomainError("tooMuchShortage", { code: p?.code ?? String(productId), max });
      }
    }

    // 1. Void the old receipt and put its items back.
    await tx.stockMovement.createMany({
      data: old.items.map((i) => ({
        productId: i.productId,
        locationId: old.sourceLocationId,
        qty: i.qty,
        type: "SALE_REVERSAL" as const,
        receiptId: old.id,
        userId: user.id,
        note: reason,
      })),
    });
    await tx.receipt.update({ where: { id: old.id }, data: { status: "VOIDED" } });
    await tx.receiptEvent.create({
      data: { receiptId: old.id, fromStatus: old.status, toStatus: "VOIDED", userId: user.id, note: reason },
    });

    // 2. Create the corrected receipt and deduct its stock.
    const { store, source, items, total } = await priceLines(tx, input, lines);
    const now = new Date();
    const fresh = await tx.receipt.create({
      data: {
        status: "AT_LOADING",
        storeId: store.id,
        sourceLocationId: source.id,
        buyerName: input.buyerName || null,
        buyerPhone: input.buyerPhone || null,
        note: input.note || null,
        total,
        previousTotal: old.total,
        replacesId: old.id,
        createdById: user.id,
        paidById: user.id,
        paidAt: now,
        collectedById: old.collectedById,
        collectedAt: old.collectedAt,
        items: { create: items },
        events: { create: { toStatus: "AT_LOADING", userId: user.id, note: reason } },
      },
    });
    await tx.stockMovement.createMany({ data: saleMovements(items, source.id, fresh.id, user.id) });

    // 3. Write off the عجز from the garage the old receipt was taken from.
    if (missing.size > 0) {
      await tx.stockMovement.createMany({
        data: [...missing].map(([productId, qty]) => ({
          productId,
          locationId: old.sourceLocationId,
          qty: -qty,
          type: "SHORTAGE" as const,
          receiptId: old.id,
          userId: user.id,
          note: reason,
        })),
      });
    }

    // 4. Settle the difference.
    const diff = total.sub(old.total);
    if (!diff.isZero()) {
      await tx.payment.create({
        data: {
          receiptId: fresh.id,
          amount: diff.abs(),
          type: diff.isPositive() ? "PAYMENT" : "REFUND",
          userId: user.id,
        },
      });
    }
    return fresh;
  });
}

/** Moves a receipt to a new status, with role checks, side effects and an audit event. */
export async function transitionReceipt(
  receiptId: number,
  to: ReceiptStatus,
  user: { id: number; role: Role; locationId?: number | null },
  note?: string,
  /** MISMATCH: quantity actually found per productId at loading. */
  counts?: Record<number, number>,
) {
  return db.$transaction(async (tx) => {
    // Lock the receipt row so two people can't act on it at once.
    await tx.$queryRaw`SELECT id FROM "Receipt" WHERE id = ${receiptId} FOR UPDATE`;
    const receipt = await tx.receipt.findUnique({ where: { id: receiptId }, include: { items: true } });
    // Cashiers act only in their store, warehouse staff only in their garage.
    if (!receipt || !canSeeReceipt(user, receipt)) throw new DomainError("notFound");

    const rule = allowedTransitions(receipt.status, user.role).find((t) => t.to === to);
    if (!rule) throw new DomainError("notAllowed");
    if (rule.needsNote && !note?.trim()) throw new DomainError("noteRequired");

    // Loading counts: kept only for a mismatch, one whole number for every item on the receipt
    // (items not sent count as what the receipt says), so the correction can start from them.
    let found: Record<string, number> | undefined;
    if (to === "MISMATCH" && counts) {
      found = {};
      for (const i of receipt.items) {
        const n = counts[i.productId] ?? i.qty;
        if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new DomainError("invalid");
        found[String(i.productId)] = n;
      }
      if (Object.keys(counts).some((k) => !receipt.items.some((i) => String(i.productId) === k))) {
        throw new DomainError("badProduct");
      }
    }

    const now = new Date();
    const data: Prisma.ReceiptUpdateInput = { status: to };

    if (to === "PAID") {
      data.paidBy = { connect: { id: user.id } };
      data.paidAt = now;
      await tx.payment.create({
        data: { receiptId, amount: receipt.total, type: "PAYMENT", userId: user.id },
      });
    }
    if (to === "AT_LOADING" && receipt.status === "COLLECTING") {
      data.collectedBy = { connect: { id: user.id } };
      data.collectedAt = now;
    }
    if (to === "LOADED") {
      data.loadedBy = { connect: { id: user.id } };
      data.loadedAt = now;
    }
    if (to === "CANCELLED") {
      // Put the deducted items back into the garage they came from.
      await tx.stockMovement.createMany({
        data: receipt.items.map((i) => ({
          productId: i.productId,
          locationId: receipt.sourceLocationId,
          qty: i.qty,
          type: "SALE_REVERSAL" as const,
          receiptId,
          userId: user.id,
          note,
        })),
      });
    }

    await tx.receiptEvent.create({
      data: { receiptId, fromStatus: receipt.status, toStatus: to, userId: user.id, note: note?.trim() || null, counts: found },
    });
    return tx.receipt.update({ where: { id: receiptId }, data });
  });
}
