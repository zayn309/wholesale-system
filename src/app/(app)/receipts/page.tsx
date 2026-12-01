import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ReceiptStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dayRange, parseDay } from "@/lib/day";
import { storeScope } from "@/lib/store-scope";
import { ReceiptList, receiptListInclude } from "@/components/receipt-list";
import { DayPicker } from "@/components/day-picker";

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; date?: string; store?: string }>;
}) {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const { status, q, date, store } = await searchParams;
  const t = await getTranslations();

  const day = parseDay(date);
  const scope = await storeScope(user, store);
  const statusFilter = status && status in ReceiptStatus ? (status as ReceiptStatus) : undefined;
  const number = Number(q);
  // Searching by number or buyer looks across all dates; otherwise show the chosen day.
  const rows = await db.receipt.findMany({
    where: {
      storeId: scope.storeId,
      status: statusFilter,
      ...(q
        ? Number.isInteger(number) && number > 0
          ? { number }
          : { OR: [{ buyerName: { contains: q, mode: "insensitive" } }, { buyerPhone: { contains: q } }] }
        : { createdAt: dayRange(day) }),
    },
    include: receiptListInclude,
    orderBy: { createdAt: "desc" },
    take: q ? 100 : 500,
  });

  const filters = [undefined, ...Object.keys(ReceiptStatus)] as (string | undefined)[];
  const link = (s?: string) => {
    const p = new URLSearchParams({ date: day });
    if (scope.canPick && scope.storeId) p.set("store", String(scope.storeId));
    if (s) p.set("status", s);
    return `/receipts?${p}`;
  };
  const summaryHref = `/receipts/daily?${new URLSearchParams({
    date: day,
    ...(scope.canPick && scope.storeId ? { store: String(scope.storeId) } : {}),
  })}`;

  return (
    <div className="max-w-6xl">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {t("nav.receipts")}
          {scope.store && <span className="text-base font-medium text-ink-soft"> — {scope.store.name}</span>}
        </h1>
        <Link href={summaryHref} className="btn btn-quiet">{t("daily.open")}</Link>
      </div>

      {!q && (
        <div className="mb-4">
          <DayPicker path="/receipts" day={day} storeId={scope.storeId} stores={scope.stores} canPick={scope.canPick} />
        </div>
      )}

      <form className="mb-4 flex gap-2 max-w-md" role="search">
        {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
        {scope.canPick && scope.storeId && <input type="hidden" name="store" value={scope.storeId} />}
        <input name="q" defaultValue={q} className="field" placeholder={t("receipt.searchList")} />
        <button className="btn btn-quiet">{t("common.search")}</button>
        {q && <Link href={link(statusFilter)} className="btn btn-quiet">{t("daily.clearSearch")}</Link>}
      </form>
      {q && <p className="mb-4 text-sm text-ink-soft">{t("daily.searchAllDates")}</p>}

      <nav className="mb-5 flex flex-wrap gap-1 text-sm" aria-label={t("receipt.status")}>
        {filters.map((s) => (
          <Link
            key={s ?? "all"}
            href={link(s)}
            aria-current={statusFilter === s ? "page" : undefined}
            className="rounded-full border border-rule px-3 py-1 hover:border-ink-soft aria-[current=page]:bg-ink aria-[current=page]:text-white aria-[current=page]:border-ink"
          >
            {s ? t(`status.${s}`) : t("common.all")}
          </Link>
        ))}
      </nav>
      <ReceiptList rows={rows} empty={q ? t("receipt.noResults") : t("daily.noReceipts")} />
    </div>
  );
}
