import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeReceipt } from "@/lib/store-access";
import { receiptFormData } from "@/lib/receipt-form-data";
import { ReceiptForm } from "../../new/receipt-form";

export default async function CorrectReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const { id } = await params;
  const t = await getTranslations("correction");

  const old = await db.receipt.findUnique({
    where: { id: Number(id) || 0 },
    include: { items: true, events: { where: { toStatus: "MISMATCH" }, orderBy: { id: "desc" }, take: 1 } },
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

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold mb-2">{t("title", { number: old.number })}</h1>
      {old.events[0]?.note && (
        <p className="mb-6 text-sm">
          <span className="text-ink-soft">{t("loadingNote")}: </span>
          {old.events[0].note}
        </p>
      )}
      <ReceiptForm
        {...data}
        initial={{
          storeId: old.storeId,
          garageId: old.sourceLocationId,
          lines: old.items.map((i) => ({ productId: i.productId, qty: i.qty })),
          buyerName: old.buyerName ?? undefined,
          buyerPhone: old.buyerPhone ?? undefined,
        }}
        correction={{ oldId: old.id, oldNumber: old.number, previousTotal: Number(old.total) }}
      />
    </div>
  );
}
