import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PRINT_ROLES, RECEIPT_VIEWERS, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeReceipt } from "@/lib/store-access";
import { canReturn } from "@/lib/returns";
import { dateTime, money } from "@/lib/format";
import { Toast } from "@/components/toast";
import { allowedTransitions, CORRECT_ROLES, TRANSITIONS } from "@/lib/receipts";
import { ReceiptSheet, receiptInclude } from "@/components/receipt-sheet";
import { StatusBadge } from "@/components/status-badge";
import { TransitionPanel } from "./transition-panel";

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ new?: string; corrected?: string; done?: string; returned?: string }>;
}) {
  const user = await requireUser(RECEIPT_VIEWERS);
  const { id } = await params;
  const { new: isNew, corrected, done, returned } = await searchParams;
  const t = await getTranslations();

  const receipt = await db.receipt.findUnique({
    where: { id: Number(id) || 0 },
    include: {
      ...receiptInclude,
      events: { include: { user: { select: { name: true } } }, orderBy: { id: "asc" } },
      returns: {
        include: { user: { select: { name: true } }, items: { include: { product: { select: { name: true, code: true } } } } },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!receipt || !canSeeReceipt(user, receipt)) notFound();

  const actions = allowedTransitions(receipt.status, user.role).map((a) => ({
    to: a.to,
    needsNote: !!a.needsNote,
    label: t(`actions.${receipt.status}_${a.to}`),
    danger: a.to === "CANCELLED" || a.to === "MISMATCH",
  }));

  // Green confirmation after a step: only for a real step (from_to), never free text.
  const validSteps = new Set(Object.entries(TRANSITIONS).flatMap(([from, list]) => list.map((s) => `${from}_${s.to}`)));
  const doneKey = done && validSteps.has(done) ? done : null;

  // The latest loading mismatch, shown above the receipt until it is resolved.
  const mismatch = receipt.status === "MISMATCH" ? receipt.events.findLast((e) => e.toStatus === "MISMATCH") : undefined;

  const canCorrect =
    receipt.status === "MISMATCH" && (user.role === "ADMIN" || CORRECT_ROLES.includes(user.role));

  return (
    <div className="max-w-4xl">
      {isNew && <Toast clearParam="new" message={t("receipt.generatedNotice")} />}
      {corrected && <Toast clearParam="corrected" message={t("correction.doneNotice")} />}
      {returned && /^\d+$/.test(returned) && receipt.returns.some((r) => r.number === Number(returned)) && (
        <Toast clearParam="returned" message={t("returns.doneNotice", { number: Number(returned) })} />
      )}
      {doneKey && <Toast key={doneKey} clearParam="done" message={t(`done.${doneKey}`, { number: receipt.number })} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 no-print">
        <StatusBadge status={receipt.status} />
        <div className="flex gap-2">
          {(user.role === "ADMIN" || PRINT_ROLES.includes(user.role)) && (
            <Link className="btn btn-quiet" href={`/print/receipt/${receipt.id}`} target="_blank">
              {t("receipt.print")}
            </Link>
          )}
          {(user.role === "MANAGER" || user.role === "ADMIN") && (
            <Link className="btn btn-quiet" href="/receipts/new">{t("nav.newReceipt")}</Link>
          )}
        </div>
      </div>

      {mismatch?.note && (
        <section className="no-print mb-4 rounded-lg border-2 border-stamp-red bg-sheet p-4" aria-labelledby="mismatch-title">
          <h2 id="mismatch-title" className="font-semibold text-stamp-red">{t("mismatch.title")}</h2>
          <p className="mt-2 whitespace-pre-line">{mismatch.note}</p>
          <p className="mt-2 text-xs text-ink-soft">{mismatch.user.name}، {dateTime(mismatch.createdAt)}</p>
        </section>
      )}

      <ReceiptSheet r={receipt} />

      {canCorrect && (
        <section className="no-print mt-6 sheet rounded-lg p-5 border-stamp-red">
          <h2 className="font-semibold">{t("correction.panelTitle")}</h2>
          <p className="text-sm text-ink-soft mt-1 mb-3">{t("correction.panelHint")}</p>
          <Link className="btn" href={`/receipts/${receipt.id}/correct`}>{t("correction.start")}</Link>
        </section>
      )}

      {actions.length > 0 && (
        <TransitionPanel
          key={receipt.status}
          id={receipt.id}
          from={receipt.status}
          number={receipt.number}
          total={money(receipt.total)}
          actions={actions}
          items={receipt.items.map((i) => ({ productId: i.productId, name: i.product.name, code: i.product.code, factory: i.product.factory.name, qty: i.qty }))}
        />
      )}

      {receipt.status === "LOADED" && canReturn(user) && (
        <section className="no-print mt-6 sheet rounded-lg p-5">
          <h2 className="font-semibold">{t("returns.panelTitle")}</h2>
          <p className="text-sm text-ink-soft mt-1 mb-3">{t("returns.panelHint")}</p>
          <Link className="btn btn-quiet" href={`/receipts/${receipt.id}/return`}>{t("returns.start")}</Link>
        </section>
      )}

      {receipt.returns.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold mb-3">{t("returns.listTitle")}</h2>
          <ul className="space-y-3">
            {receipt.returns.map((r) => (
              <li key={r.id} className="sheet rounded-lg p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">
                    {t("returns.returnNumber")} <bdi dir="ltr">#{r.number}</bdi>
                  </p>
                  <p className="font-semibold text-stamp-red tabular-nums">
                    {t("returns.refunded")} {money(r.refundTotal)} {t("receipt.currency")}
                  </p>
                </div>
                <ul className="mt-2 text-sm space-y-0.5">
                  {r.items.map((i) => (
                    <li key={i.id}>
                      {i.product.name} × {i.qty} —{" "}
                      <span className={i.condition === "DAMAGED" ? "text-stamp-red" : ""}>
                        {t(`returns.condition.${i.condition}`)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm">{r.reason}</p>
                <p className="mt-1 text-xs text-ink-soft">{r.user.name}، {dateTime(r.createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h2 className="font-semibold mb-3">{t("receipt.history")}</h2>
        <ol className="border-s-2 border-rule ms-2 space-y-3">
          {receipt.events.map((e) => (
            <li key={e.id} className="ps-4 relative">
              <span className="absolute -start-[5px] top-2 size-2 rounded-full bg-ink" aria-hidden />
              <p>
                <span className="font-medium">{t(`status.${e.toStatus}`)}</span>
                <span className="text-ink-soft text-sm"> — {e.user.name}, {dateTime(e.createdAt)}</span>
              </p>
              {e.note && <p className="text-sm whitespace-pre-line">{e.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
