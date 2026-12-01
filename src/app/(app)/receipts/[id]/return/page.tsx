import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { returnedSoFar } from "@/lib/returns";
import { canSeeReceipt } from "@/lib/store-access";
import { ReturnForm } from "./return-form";

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const { id } = await params;
  const t = await getTranslations("returns");

  const receipt = await db.receipt.findUnique({
    where: { id: Number(id) || 0 },
    include: { items: { include: { product: { include: { factory: { select: { name: true } } } } }, orderBy: { id: "asc" } } },
  });
  if (!receipt || !canSeeReceipt(user, receipt)) notFound();
  if (receipt.status !== "LOADED") redirect(`/receipts/${receipt.id}`);

  const already = await returnedSoFar(receipt.id);
  const lines = receipt.items.map((i) => ({
    productId: i.productId,
    code: i.product.code,
    name: i.product.name,
    factory: i.product.factory.name,
    sold: i.qty,
    returned: already.get(i.productId) ?? 0,
    unitPrice: Number(i.unitPrice),
  }));

  return (
    <div className="max-w-4xl">
      <Link href={`/receipts/${receipt.id}`} className="text-sm text-ink-soft hover:text-ink">
        {t("backToReceipt", { number: receipt.number })}
      </Link>
      <h1 className="mt-2 mb-1 text-2xl font-bold">{t("title", { number: receipt.number })}</h1>
      <p className="mb-6 text-sm text-ink-soft">{t("intro")}</p>
      <ReturnForm receiptId={receipt.id} receiptNumber={receipt.number} lines={lines} />
    </div>
  );
}
