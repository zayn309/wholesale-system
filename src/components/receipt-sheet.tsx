import { getTranslations } from "next-intl/server";
import type { Prisma } from "@prisma/client";
import { dateTime, money, qty } from "@/lib/format";

export const receiptInclude = {
  store: true,
  sourceLocation: true,
  createdBy: { select: { name: true } },
  paidBy: { select: { name: true } },
  collectedBy: { select: { name: true } },
  loadedBy: { select: { name: true } },
  items: { include: { product: true }, orderBy: { id: "asc" } },
  replaces: { select: { id: true, number: true } },
  replacedBy: { select: { id: true, number: true } },
} satisfies Prisma.ReceiptInclude;

export type FullReceipt = Prisma.ReceiptGetPayload<{ include: typeof receiptInclude }>;

/** The cashier's stamp: what the paper receipt would carry. */
export async function PaymentStamp({ r, animate }: { r: FullReceipt; animate?: boolean }) {
  const t = await getTranslations("stamp");
  const cls = `stamp ${animate ? "stamp-in" : ""}`;
  if (r.status === "CANCELLED" || r.status === "VOIDED")
    return <div className={cls} data-tone="red">{t(r.status)}</div>;
  if (r.paidAt)
    return (
      <div className={cls}>
        {t("PAID")}
        <small>{dateTime(r.paidAt)}</small>
        {r.paidBy && <small>{r.paidBy.name}</small>}
      </div>
    );
  return <div className={cls} data-tone="amber">{t("UNPAID")}</div>;
}

async function CorrectionSummary({ previous, total }: { previous: Prisma.Decimal; total: Prisma.Decimal }) {
  const t = await getTranslations("correction");
  const diff = total.sub(previous);
  return (
    <dl className="mx-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 pb-4 text-sm">
      <dt className="text-ink-soft">{t("previousTotal")}</dt>
      <dd className="text-end">{money(previous)}</dd>
      <dt className="font-semibold">
        {diff.isZero() ? t("noDifference") : diff.isPositive() ? t("collected") : t("refunded")}
      </dt>
      <dd className="text-end font-semibold">{money(diff.abs())}</dd>
    </dl>
  );
}

export async function ReceiptSheet({ r, animateStamp }: { r: FullReceipt; animateStamp?: boolean }) {
  const t = await getTranslations();

  const people: [string, string | undefined, Date | null][] = [
    [t("receipt.createdBy"), r.createdBy.name, r.createdAt],
    [t("receipt.paidBy"), r.paidBy?.name, r.paidAt],
    [t("receipt.collectedBy"), r.collectedBy?.name, r.collectedAt],
    [t("receipt.loadedBy"), r.loadedBy?.name, r.loadedAt],
  ];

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
              {t("correction.replaces")} <bdi dir="ltr">#{r.replaces.number}</bdi>
            </p>
          )}
          {r.replacedBy && (
            <p className="mt-1 text-sm font-medium text-stamp-red">
              {t("correction.replacedBy")} <bdi dir="ltr">#{r.replacedBy.number}</bdi>
            </p>
          )}
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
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
                <dd><bdi dir="ltr">{r.buyerPhone}</bdi></dd>
              </>
            )}
          </dl>
        </div>
        <div className="pt-2 pe-2">
          <PaymentStamp r={r} animate={animateStamp} />
        </div>
      </header>

      <div className="overflow-x-auto px-2">
        <table className="ledger">
          <thead>
            <tr>
              <th>{t("receipt.code")}</th>
              <th>{t("receipt.product")}</th>
              <th className="num">{t("receipt.qty")}</th>
              <th className="num">{t("receipt.unitPrice")}</th>
              <th className="num">{t("receipt.lineTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.id}>
                <td><bdi dir="ltr" className="text-ink-soft">{i.product.code}</bdi></td>
                <td>{i.product.name}</td>
                <td className="num">{qty(i.qty)} <span className="text-ink-soft text-sm">{i.product.unit}</span></td>
                <td className="num">{money(i.unitPrice)}</td>
                <td className="num font-medium">{money(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-baseline justify-between px-6 py-4 border-t-2 border-ink mx-2">
        <span className="text-ink-soft">{t("receipt.total")}</span>
        <span className="text-2xl font-bold">
          {money(r.total)} <span className="text-base font-medium text-ink-soft">{t("receipt.currency")}</span>
        </span>
      </div>

      {r.previousTotal && <CorrectionSummary previous={r.previousTotal} total={r.total} />}

      {r.note && <p className="px-6 pb-2 text-sm"><span className="text-ink-soft">{t("common.note")}: </span>{r.note}</p>}

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 px-6 pt-4 text-sm">
        {people.map(([label, name, at]) => (
          <div key={label}>
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-medium">{name ?? "—"}</dd>
            {at && name && <dd className="text-ink-soft text-xs">{dateTime(at)}</dd>}
          </div>
        ))}
      </dl>
    </article>
  );
}
