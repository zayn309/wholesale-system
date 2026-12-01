import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReceiptStatus, Role } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { receiptScopeFor } from "@/lib/store-access";
import { ReceiptList, receiptListInclude } from "@/components/receipt-list";
import { AutoRefresh } from "@/components/auto-refresh";

const STAGES: Record<string, { statuses: ReceiptStatus[]; roles: Role[] }> = {
  // MISMATCH shows here too: the cashier issues the corrected receipt.
  cashier: { statuses: ["PENDING_PAYMENT", "MISMATCH"], roles: ["CASHIER", "MANAGER"] },
  warehouse: { statuses: ["PAID", "COLLECTING"], roles: ["WAREHOUSE", "MANAGER"] },
  loading: { statuses: ["AT_LOADING", "MISMATCH"], roles: ["LOADING", "MANAGER"] },
};

export default async function QueuePage({ params }: { params: Promise<{ stage: string }> }) {
  const { stage } = await params;
  const cfg = STAGES[stage];
  if (!cfg) notFound();
  const user = await requireUser(cfg.roles);
  const t = await getTranslations("queue");

  const rows = await db.receipt.findMany({
    // A cashier sees only their store, warehouse staff only their garage.
    where: { status: { in: cfg.statuses }, ...receiptScopeFor(user) },
    include: receiptListInclude,
    orderBy: { createdAt: "asc" }, // oldest first: first come, first served
    take: 200,
  });

  return (
    <div className="max-w-6xl">
      <div className="flex items-baseline justify-between mb-6 gap-4">
        <h1 className="text-2xl font-bold">{t(`${stage}.title`)}</h1>
        <span className="text-ink-soft text-sm">{t("count", { count: rows.length })}</span>
      </div>
      <ReceiptList rows={rows} empty={t(`${stage}.empty`)} />
      <AutoRefresh seconds={15} />
    </div>
  );
}
