import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { RECEIPT_VIEWERS, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ReceiptSheet, receiptInclude } from "@/components/receipt-sheet";
import { PrintButton } from "./print-button";

// A4/A5 layout for now; switch to 80mm thermal once we know the cashier's printer.
export default async function PrintReceipt({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(RECEIPT_VIEWERS);
  const { id } = await params;
  const t = await getTranslations("receipt");
  const r = await db.receipt.findUnique({ where: { id: Number(id) || 0 }, include: receiptInclude });
  if (!r) notFound();

  return (
    <main className="mx-auto max-w-[190mm] p-6 print:p-0">
      <div className="no-print mb-4 flex justify-end">
        <PrintButton label={t("print")} />
      </div>
      <ReceiptSheet r={r} />
      <div className="mt-10 grid grid-cols-2 gap-10 px-6 text-sm">
        <div className="border-t border-ink pt-1 text-ink-soft">{t("cashierSignature")}</div>
        <div className="border-t border-ink pt-1 text-ink-soft">{t("stampArea")}</div>
      </div>
    </main>
  );
}
