import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateTime, money, qty } from "@/lib/format";

/**
 * العجز (2026-12-02): pieces a receipt promised that the garage didn't have, found at
 * loading and written off by the cashier when issuing the corrected receipt.
 * Value = the price on the receipt the piece was sold on.
 */
export default async function ShortagesPage({ searchParams }: { searchParams: Promise<{ garage?: string }> }) {
  await requireUser(["MANAGER"]);
  const t = await getTranslations();
  const { garage } = await searchParams;

  const garages = await db.location.findMany({ where: { type: "GARAGE" }, orderBy: { id: "asc" } });
  const garageId = garages.find((g) => g.id === Number(garage))?.id;

  const rows = await db.stockMovement.findMany({
    where: { type: "SHORTAGE", ...(garageId ? { locationId: garageId } : {}) },
    orderBy: { id: "desc" },
    take: 500,
    include: {
      product: { select: { code: true, name: true, factory: { select: { name: true } } } },
      location: { select: { name: true } },
      user: { select: { name: true } },
      receipt: { select: { id: true, number: true, items: { select: { productId: true, unitPrice: true } } } },
    },
  });

  const list = rows.map((m) => {
    const pieces = -m.qty;
    const price = Number(m.receipt?.items.find((i) => i.productId === m.productId)?.unitPrice ?? 0);
    return { ...m, pieces, value: pieces * price };
  });
  const totalPieces = list.reduce((s, r) => s + r.pieces, 0);
  const totalValue = list.reduce((s, r) => s + r.value, 0);

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-bold mb-1">{t("nav.shortages")}</h1>
      <p className="text-ink-soft text-sm mb-6">{t("shortage.subtitle")}</p>

      <form className="mb-4 flex flex-wrap items-end gap-2" method="get">
        <label className="block">
          <span className="text-sm text-ink-soft">{t("receipt.source")}</span>
          <select name="garage" defaultValue={garageId ?? ""} className="field mt-1">
            <option value="">{t("shortage.allGarages")}</option>
            {garages.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-quiet">{t("shortage.show")}</button>
      </form>

      <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-1">
        <div>
          <dt className="text-sm text-ink-soft">{t("shortage.totalPieces")}</dt>
          <dd className="text-xl font-bold tabular-nums">{qty(totalPieces)}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-soft">{t("shortage.totalValue")}</dt>
          <dd className="text-xl font-bold text-stamp-red tabular-nums">
            {money(totalValue)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
          </dd>
        </div>
      </dl>

      <div className="sheet rounded-lg overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th>{t("receipt.createdAt")}</th>
              <th>{t("product.name")}</th>
              <th>{t("receipt.source")}</th>
              <th className="num">{t("shortage.pieces")}</th>
              <th className="num">{t("shortage.value")}</th>
              <th>{t("shortage.receipt")}</th>
              <th>{t("shortage.by")}</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr><td colSpan={7} className="text-center text-ink-soft py-8">{t("shortage.empty")}</td></tr>
            )}
            {list.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{dateTime(r.createdAt)}</td>
                <td>
                  {r.product.name}
                  <span className="block text-xs text-ink-soft">
                    <bdi dir="ltr">{r.product.code}</bdi> · {r.product.factory.name}
                  </span>
                  {r.note && <span className="block text-xs text-ink-soft">{r.note}</span>}
                </td>
                <td>{r.location.name}</td>
                <td className="num font-semibold text-stamp-red">{qty(r.pieces)}</td>
                <td className="num">{money(r.value)}</td>
                <td>
                  {r.receipt && (
                    <Link className="underline" href={`/receipts/${r.receipt.id}`}>
                      <bdi dir="ltr">#{r.receipt.number}</bdi>
                    </Link>
                  )}
                </td>
                <td>{r.user.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
