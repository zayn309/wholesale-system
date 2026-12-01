import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Prisma } from "@prisma/client";
import { PRINT_ROLES, hasRole, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dayRange, parseDay } from "@/lib/day";
import { dateTime, dayLong, money, time } from "@/lib/format";
import { storeScope } from "@/lib/store-scope";
import { DayPicker } from "@/components/day-picker";
import { PrintNowButton } from "@/components/print-now-button";

/**
 * Daily summary (فاتورة مجمعة): every payment and refund recorded on one day,
 * with the cash taken in. It should match the drawer (decided 2026-12-01).
 */
export default async function DailySummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; store?: string }>;
}) {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const { date, store } = await searchParams;
  const t = await getTranslations();

  const day = parseDay(date);
  const scope = await storeScope(user, store);
  const payments = await db.payment.findMany({
    where: { createdAt: dayRange(day), receipt: { storeId: scope.storeId } },
    include: {
      receipt: { select: { id: true, number: true, buyerName: true, replacesId: true, store: { select: { name: true } } } },
      return: { select: { number: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const zero = new Prisma.Decimal(0);
  const collected = payments.filter((p) => p.type === "PAYMENT").reduce((s, p) => s.add(p.amount), zero);
  const refunded = payments.filter((p) => p.type === "REFUND").reduce((s, p) => s.add(p.amount), zero);
  const net = collected.sub(refunded);
  const receiptCount = new Set(payments.map((p) => p.receiptId)).size;
  const showStore = !scope.storeId;

  const kind = (p: (typeof payments)[number]) =>
    p.return
      ? t("daily.kindReturn", { number: p.return.number })
      : p.type === "REFUND"
        ? t("daily.kindRefund")
        : p.receipt.replacesId
          ? t("daily.kindDifference")
          : t("daily.kindPayment");

  const backHref = `/receipts?${new URLSearchParams({
    date: day,
    ...(scope.canPick && scope.storeId ? { store: String(scope.storeId) } : {}),
  })}`;

  return (
    <div className="max-w-4xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="text-sm text-ink-soft hover:text-ink">{t("daily.backToList")}</Link>
        {hasRole(user, PRINT_ROLES) && payments.length > 0 && <PrintNowButton label={t("daily.print")} />}
      </div>
      <div className="no-print mb-6">
        <DayPicker path="/receipts/daily" day={day} storeId={scope.storeId} stores={scope.stores} canPick={scope.canPick} />
      </div>

      <article className="sheet rounded-lg p-6 print:border-0 print:p-0">
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b-2 border-ink pb-4">
          <div>
            <h1 className="text-2xl font-bold">{t("daily.title")}</h1>
            <p className="mt-1">{scope.store?.name ?? t("daily.allStores")}</p>
          </div>
          <div className="text-end text-sm">
            <p className="font-semibold">{dayLong(day)}</p>
            <p className="text-ink-soft">{t("daily.printedAt", { at: dateTime(new Date()) })}</p>
          </div>
        </header>

        {payments.length === 0 ? (
          <p className="py-12 text-center text-ink-soft">{t("daily.empty")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-rule text-ink-soft">
                <th className="py-2 text-start font-medium">{t("daily.time")}</th>
                <th className="py-2 text-start font-medium">{t("receipt.number")}</th>
                {showStore && <th className="py-2 text-start font-medium">{t("receipt.store")}</th>}
                <th className="py-2 text-start font-medium">{t("receipt.buyerName")}</th>
                <th className="py-2 text-start font-medium">{t("daily.kind")}</th>
                <th className="py-2 text-end font-medium">{t("daily.amount")}</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-rule/60 break-inside-avoid">
                  <td className="py-2 tabular-nums">{time(p.createdAt)}</td>
                  <td className="py-2">
                    <Link href={`/receipts/${p.receipt.id}`} className="font-medium hover:underline print:no-underline">
                      <bdi dir="ltr">#{p.receipt.number}</bdi>
                    </Link>
                  </td>
                  {showStore && <td className="py-2">{p.receipt.store.name}</td>}
                  <td className="py-2">{p.receipt.buyerName ?? "—"}</td>
                  <td className="py-2">{kind(p)}</td>
                  <td className={`py-2 text-end tabular-nums ${p.type === "REFUND" ? "text-stamp-red" : ""}`}>
                    {p.type === "REFUND" ? "−" : ""}
                    {money(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <dl className="mt-6 ms-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm break-inside-avoid">
          <dt className="text-ink-soft">{t("daily.receiptCount")}</dt>
          <dd className="text-end tabular-nums">{receiptCount}</dd>
          <dt className="text-ink-soft">{t("daily.collected")}</dt>
          <dd className="text-end tabular-nums">{money(collected)}</dd>
          <dt className="text-ink-soft">{t("daily.refunded")}</dt>
          <dd className="text-end tabular-nums text-stamp-red">{refunded.isZero() ? money(0) : `−${money(refunded)}`}</dd>
          <dt className="mt-2 border-t-2 border-ink pt-2 text-base font-bold">{t("daily.net")}</dt>
          <dd className="mt-2 border-t-2 border-ink pt-2 text-end text-xl font-bold tabular-nums">
            {money(net)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
          </dd>
        </dl>

        {/* Room for the cashier to sign when handing over the day's cash. */}
        <div className="mt-[25mm] hidden grid-cols-2 gap-10 text-sm print:grid">
          <div className="border-t border-ink pt-1 text-ink-soft">{t("receipt.cashierSignature")}</div>
          <div className="border-t border-ink pt-1 text-ink-soft">{t("daily.receivedBy")}</div>
        </div>
      </article>
    </div>
  );
}
