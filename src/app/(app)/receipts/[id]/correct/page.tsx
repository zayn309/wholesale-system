import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeReceipt } from "@/lib/store-access";
import { receiptFormData } from "@/lib/receipt-form-data";
import { qty } from "@/lib/format";
import { ReceiptForm } from "../../new/receipt-form";

/** The counts saved with the mismatch ({ "<productId>": qty }), or null for older mismatches without them. */
function loadingCounts(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) if (Number.isInteger(v) && (v as number) >= 0) out[k] = v as number;
  return out;
}

export default async function CorrectReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const { id } = await params;
  const t = await getTranslations("correction");

  const old = await db.receipt.findUnique({
    where: { id: Number(id) || 0 },
    include: {
      items: { include: { product: { select: { name: true, code: true } } }, orderBy: { id: "asc" } },
      events: { where: { toStatus: "MISMATCH" }, orderBy: { id: "desc" }, take: 1 },
    },
  });
  if (!old || !canSeeReceipt(user, old)) notFound();
  if (old.status !== "MISMATCH") redirect(`/receipts/${old.id}`);

  const data = await receiptFormData();
  // A cashier can't move the corrected receipt to another store.
  if (user.role === "CASHIER") data.stores = data.stores.filter((st) => st.id === old.storeId);
  // The old receipt's items go back to the garage when it is voided, so count them as available.
  for (const i of old.items) {
    const key = `${i.productId}:${old.sourceLocationId}`;
    data.stock[key] = (data.stock[key] ?? 0) + i.qty;
  }

  // Start from what the loading area counted, when it recorded counts; the cashier reviews and can still edit.
  const counts = loadingCounts(old.events[0]?.counts);
  const startQty = (i: (typeof old.items)[number]) => counts?.[String(i.productId)] ?? i.qty;
  const changed = counts ? old.items.filter((i) => startQty(i) !== i.qty) : [];

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold mb-2">{t("title", { number: old.number })}</h1>
      {old.events[0]?.note && (
        <div className="mb-6 rounded-lg border-2 border-stamp-red p-4 text-sm">
          <p className="font-semibold text-stamp-red">{t("loadingNote")}</p>
          <p className="mt-1 whitespace-pre-line">{old.events[0].note}</p>
        </div>
      )}
      {changed.length > 0 && (
        <div className="mb-6 rounded-lg border border-rule bg-sheet p-4 text-sm">
          <p className="font-semibold">{t("prefilled")}</p>
          <ul className="mt-2 space-y-1">
            {changed.map((i) => (
              <li key={i.id}>
                {i.product.name} (<bdi dir="ltr">{i.product.code}</bdi>):{" "}
                {t("prefilledLine", { from: qty(i.qty), to: qty(startQty(i)) })}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-ink-soft">{t("prefilledHint")}</p>
        </div>
      )}
      <ReceiptForm
        {...data}
        initial={{
          storeId: old.storeId,
          garageId: old.sourceLocationId,
          lines: old.items.map((i) => ({ productId: i.productId, qty: startQty(i) })).filter((l) => l.qty > 0),
          buyerName: old.buyerName ?? undefined,
          buyerPhone: old.buyerPhone ?? undefined,
        }}
        correction={{
          oldId: old.id,
          oldNumber: old.number,
          previousTotal: Number(old.total),
          oldGarageId: old.sourceLocationId,
          oldItems: old.items.map((i) => ({ productId: i.productId, qty: i.qty })),
        }}
      />
    </div>
  );
}
