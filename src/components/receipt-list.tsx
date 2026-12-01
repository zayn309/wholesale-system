import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Location, Receipt, ReceiptStatus } from "@prisma/client";
import { dateTime, money } from "@/lib/format";
import { StatusBadge } from "./status-badge";

type Row = Receipt & {
  store: Location;
  sourceLocation: Location;
  createdBy: { name: string };
  _count: { items: number };
};

export const receiptListInclude = {
  store: true,
  sourceLocation: true,
  createdBy: { select: { name: true } },
  _count: { select: { items: true } },
} as const;

export async function ReceiptList({
  rows,
  empty,
}: {
  rows: Row[];
  empty: string;
}) {
  const t = await getTranslations();
  if (rows.length === 0)
    return <p className="py-16 text-center text-ink-soft">{empty}</p>;

  return (
    <>
      {/* Phone: one card per receipt, the whole card opens it. */}
      <ul className="md:hidden space-y-2">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              href={`/receipts/${r.id}`}
              className="sheet block rounded-lg p-4 active:bg-paper"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xl font-bold">
                  <bdi dir="ltr">#{r.number}</bdi>
                </span>
                <StatusBadge status={r.status as ReceiptStatus} />
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {dateTime(r.createdAt)} · {r.store.name} ·{" "}
                {r.sourceLocation.name}
              </p>
              <p className="mt-1 text-sm">
                {r.buyerName ?? "—"} · {r._count.items} {t("receipt.itemCount")}{" "}
                ·{" "}
                <span className="font-medium tabular-nums">
                  {money(r.total)} {t("receipt.currency")}
                </span>
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden md:block sheet rounded-lg overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th>{t("receipt.number")}</th>
              <th>{t("receipt.createdAt")}</th>
              <th>{t("receipt.store")}</th>
              <th>{t("receipt.source")}</th>
              <th>{t("receipt.buyerName")}</th>
              <th className="num">{t("receipt.itemCount")}</th>
              <th className="num">{t("receipt.total")}</th>
              <th>{t("receipt.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-paper/60">
                <td>
                  <Link
                    href={`/receipts/${r.id}`}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    <bdi dir="ltr">#{r.number}</bdi>
                  </Link>
                </td>
                <td className="text-sm text-ink-soft whitespace-nowrap">
                  {dateTime(r.createdAt)}
                </td>
                <td>{r.store.name}</td>
                <td>{r.sourceLocation.name}</td>
                <td>{r.buyerName ?? "—"}</td>
                <td className="num">{r._count.items}</td>
                <td className="num font-medium whitespace-nowrap">
                  {money(r.total)}
                </td>
                <td>
                  <StatusBadge status={r.status as ReceiptStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
