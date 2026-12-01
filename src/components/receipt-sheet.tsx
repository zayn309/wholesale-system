import { getTranslations } from "next-intl/server";
import type { Prisma } from "@prisma/client";
import { dateTime, money, qty } from "@/lib/format";

export const receiptInclude = {
  store: true,
  sourceLocation: true,
  items: {
    include: { product: { include: { factory: { select: { name: true } } } } },
    orderBy: { id: "asc" },
  },
  replaces: { select: { id: true, number: true } },
  replacedBy: { select: { id: true, number: true } },
} satisfies Prisma.ReceiptInclude;

export type FullReceipt = Prisma.ReceiptGetPayload<{
  include: typeof receiptInclude;
}>;

async function CorrectionSummary({
  previous,
  total,
}: {
  previous: Prisma.Decimal;
  total: Prisma.Decimal;
}) {
  const t = await getTranslations("correction");
  const diff = total.sub(previous);
  return (
    <dl className="mx-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 pb-4 text-sm">
      <dt className="text-ink-soft">{t("previousTotal")}</dt>
      <dd className="text-end">{money(previous)}</dd>
      <dt className="font-semibold">
        {diff.isZero()
          ? t("noDifference")
          : diff.isPositive()
            ? t("collected")
            : t("refunded")}
      </dt>
      <dd className="text-end font-semibold">{money(diff.abs())}</dd>
    </dl>
  );
}

/**
 * The receipt as printed and shown on screen. It carries no "paid" stamp (the cashier
 * stamps the paper with the shop's legal stamp) and no staff names: only when it was
 * issued. Who did what stays internal, in the receipt's history (2026-12-01).
 */
export async function ReceiptSheet({ r }: { r: FullReceipt }) {
  const t = await getTranslations();

  return (
    <article className="sheet sheet-torn rounded-t-lg">
      <header className="flex flex-wrap items-start justify-between gap-6 px-6 pt-6 pb-4">
        <div>
          <p className="text-sm text-ink-soft">{t("app.name")}</p>
          <h2 className="text-3xl font-bold mt-1">
            {t("receipt.title")} <bdi dir="ltr">#{r.number}</bdi>
          </h2>
          {r.replaces && (
            <p className="mt-1 text-sm font-medium text-stamp">
              {t("correction.replaces")}{" "}
              <bdi dir="ltr">#{r.replaces.number}</bdi>
            </p>
          )}
          {(r.status === "CANCELLED" || r.status === "VOIDED") && (
            <p className="mt-1 text-lg font-bold text-stamp-red">
              {t(`receiptState.${r.status}`)}
            </p>
          )}
          {r.status === "LOADED" && (
            <p className="mt-1 text-lg font-bold text-stamp-green">
              ✓ {t("receiptState.LOADED")}
            </p>
          )}
          {r.replacedBy && (
            <p className="mt-1 text-sm font-medium text-stamp-red">
              {t("correction.replacedBy")}{" "}
              <bdi dir="ltr">#{r.replacedBy.number}</bdi>
            </p>
          )}
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-soft">{t("receipt.issuedAt")}</dt>
            <dd>{dateTime(r.createdAt)}</dd>
            <dt className="text-ink-soft">{t("receipt.store")}</dt>
            <dd>{r.store.name}</dd>
            <dt className="text-ink-soft">{t("receipt.source")}</dt>
            <dd>{r.sourceLocation.name}</dd>
            {r.buyerName && (
              <>
                <dt className="text-ink-soft">{t("receipt.buyerName")}</dt>
                <dd>{r.buyerName}</dd>
              </>
            )}
            {r.buyerPhone && (
              <>
                <dt className="text-ink-soft">{t("receipt.buyerPhone")}</dt>
                <dd>
                  <bdi dir="ltr">{r.buyerPhone}</bdi>
                </dd>
              </>
            )}
          </dl>
        </div>
      </header>

      {/* Phone: one card per item, quantity large (what the warehouse needs). PC and print: the table. */}
      <ul className="md:hidden print:hidden mx-2 divide-y divide-rule border-t-2 border-ink">
        {r.items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{i.product.name}</p>
              <p className="text-sm text-ink-soft">
                <bdi dir="ltr">{i.product.code}</bdi> · {i.product.factory.name}
              </p>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-2 tabular-nums">
                <span className="text-lg font-bold">
                  {money(i.lineTotal)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
                </span>
                <span className="text-sm text-ink-soft">
                  ({money(i.unitPrice)} × {qty(i.qty)})
                </span>
              </p>
            </div>
            <div className="shrink-0 min-w-14 rounded-md border border-rule px-2 py-1 text-center">
              <p className="text-2xl font-bold leading-tight tabular-nums">
                {qty(i.qty)}
              </p>
              <p className="text-xs text-ink-soft">{i.product.unit}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden md:block print:block overflow-x-auto px-2">
        <table className="ledger">
          <thead>
            <tr>
              <th className="whitespace-nowrap">{t("receipt.code")}</th>
              <th>{t("receipt.product")}</th>
              <th>{t("product.factory")}</th>
              <th className="num whitespace-nowrap">{t("receipt.qty")}</th>
              <th className="num whitespace-nowrap">
                {t("receipt.unitPrice")}
              </th>
              <th className="num whitespace-nowrap">
                {t("receipt.lineTotal")}
              </th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap">
                  <bdi dir="ltr" className="text-ink-soft">
                    {i.product.code}
                  </bdi>
                </td>
                <td>{i.product.name}</td>
                <td className="text-ink-soft">{i.product.factory.name}</td>
                <td className="num whitespace-nowrap">
                  {qty(i.qty)}{" "}
                  <span className="text-ink-soft text-sm">
                    {i.product.unit}
                  </span>
                </td>
                <td className="num whitespace-nowrap">{money(i.unitPrice)}</td>
                <td className="num font-medium whitespace-nowrap">
                  {money(i.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-baseline justify-between px-6 py-4 border-t-2 border-ink mx-2">
        <span className="text-ink-soft">{t("receipt.total")}</span>
        <span className="text-2xl font-bold">
          {money(r.total)}{" "}
          <span className="text-base font-medium text-ink-soft">
            {t("receipt.currency")}
          </span>
        </span>
      </div>

      {r.previousTotal && (
        <CorrectionSummary previous={r.previousTotal} total={r.total} />
      )}

      {r.note && (
        <p className="px-6 pb-2 text-sm">
          <span className="text-ink-soft">{t("common.note")}: </span>
          {r.note}
        </p>
      )}
    </article>
  );
}
