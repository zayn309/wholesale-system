import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ReceiptStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ReceiptList, receiptListInclude } from "@/components/receipt-list";

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requireUser(["CASHIER", "MANAGER"]);
  const { status, q } = await searchParams;
  const t = await getTranslations();

  const statusFilter = status && status in ReceiptStatus ? (status as ReceiptStatus) : undefined;
  const number = Number(q);
  const rows = await db.receipt.findMany({
    where: {
      status: statusFilter,
      ...(q
        ? Number.isInteger(number) && number > 0
          ? { number }
          : { OR: [{ buyerName: { contains: q, mode: "insensitive" } }, { buyerPhone: { contains: q } }] }
        : {}),
    },
    include: receiptListInclude,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const filters = [undefined, ...Object.keys(ReceiptStatus)] as (string | undefined)[];

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-bold mb-4">{t("nav.receipts")}</h1>
      <form className="mb-4 flex gap-2 max-w-md" role="search">
        {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
        <input name="q" defaultValue={q} className="field" placeholder={t("receipt.searchList")} />
        <button className="btn btn-quiet">{t("common.search")}</button>
      </form>
      <nav className="mb-5 flex flex-wrap gap-1 text-sm" aria-label={t("receipt.status")}>
        {filters.map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/receipts?status=${s}` : "/receipts"}
            aria-current={statusFilter === s ? "page" : undefined}
            className="rounded-full border border-rule px-3 py-1 hover:border-ink-soft aria-[current=page]:bg-ink aria-[current=page]:text-white aria-[current=page]:border-ink"
          >
            {s ? t(`status.${s}`) : t("common.all")}
          </Link>
        ))}
      </nav>
      <ReceiptList rows={rows} empty={t("receipt.noResults")} />
    </div>
  );
}
