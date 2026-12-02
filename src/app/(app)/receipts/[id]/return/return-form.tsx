"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createReturnAction, type ActionState } from "@/app/actions";
import { money, qty as fmtQty } from "@/lib/format";

type Line = {
  productId: number;
  code: string;
  name: string;
  factory: string;
  sold: number;
  returned: number;
  unitPrice: number;
};
type Counts = { intact: number; damaged: number };

/** Buyer return: how many of each item come back intact or damaged, and why. Confirms before saving. */
export function ReturnForm({ receiptId, receiptNumber, lines }: { receiptId: number; receiptNumber: number; lines: Line[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ActionState>(null);
  const [counts, setCounts] = useState<Record<number, Counts>>({});
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (confirming && !d.open) d.showModal();
    if (!confirming && d.open) d.close();
  }, [confirming]);

  const get = (id: number) => counts[id] ?? { intact: 0, damaged: 0 };
  const left = (l: Line) => l.sold - l.returned;
  const set = (l: Line, key: keyof Counts, raw: string) => {
    const n = Math.max(0, Math.floor(Number(raw)) || 0);
    setCounts((c) => ({ ...c, [l.productId]: { ...get(l.productId), [key]: n } }));
  };

  const over = lines.filter((l) => get(l.productId).intact + get(l.productId).damaged > left(l));
  const chosen = lines.filter((l) => get(l.productId).intact + get(l.productId).damaged > 0);
  const refund = chosen.reduce((s, l) => s + (get(l.productId).intact + get(l.productId).damaged) * l.unitPrice, 0);
  const pieces = (key: keyof Counts) => chosen.reduce((s, l) => s + get(l.productId)[key], 0);
  const canSubmit = chosen.length > 0 && over.length === 0 && reason.trim().length > 0 && !pending;

  function submit() {
    setError(null);
    start(async () => {
      const res = await createReturnAction({
        receiptId,
        reason,
        items: chosen.map((l) => ({ productId: l.productId, ...get(l.productId) })),
      });
      setConfirming(false);
      if (!res?.ok || !res.number) return setError(res);
      router.push(`/receipts/${receiptId}?returned=${res.number}`);
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) setConfirming(true);
      }}
    >
      <ul className="space-y-3">
        {lines.map((l) => {
          const c = get(l.productId);
          const bad = c.intact + c.damaged > left(l);
          const none = left(l) === 0;
          return (
            <li key={l.productId} className={`sheet rounded-lg p-4 ${bad ? "border-stamp-red" : ""} ${none ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {l.name} <span className="text-sm font-normal text-ink-soft">— <bdi dir="ltr">{l.code}</bdi> · {l.factory}</span>
                </p>
                <p className="text-sm text-ink-soft">
                  {t("returns.sold")} {fmtQty(l.sold)}
                  {l.returned > 0 && <> · {t("returns.returnedBefore")} {fmtQty(l.returned)}</>}
                  {" · "}
                  {money(l.unitPrice)} {t("receipt.currency")}
                </p>
              </div>
              {none ? (
                <p className="mt-2 text-sm">{t("returns.allReturned")}</p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
                  <label className="block">
                    <span className="text-sm text-ink-soft">{t("returns.intact")}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={left(l)}
                      value={c.intact || ""}
                      onChange={(e) => set(l, "intact", e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      className="field mt-1 text-lg"
                      placeholder="0"
                    />
                  </label>
                  <label className="block">
                    <span className="text-sm text-ink-soft">{t("returns.damaged")}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={left(l)}
                      value={c.damaged || ""}
                      onChange={(e) => set(l, "damaged", e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      className="field mt-1 text-lg"
                      placeholder="0"
                    />
                  </label>
                </div>
              )}
              {bad && (
                <p role="alert" className="mt-2 text-sm text-stamp-red">
                  {t("returns.tooMany", { max: fmtQty(left(l)) })}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <label className="block">
        <span className="text-sm text-ink-soft">{t("returns.reason")}</span>
        <textarea
          className="field mt-1"
          rows={2}
          maxLength={500}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>

      <p className="text-sm text-ink-soft">{t("returns.damagedHint")}</p>

      {error?.error && (
        <p role="alert" className="text-sm text-stamp-red">
          {t(`errors.${error.error}`, error.detail ?? {})}
        </p>
      )}

      <div className="sticky bottom-0 z-20 -mx-5 flex items-center gap-3 border-t border-rule bg-paper/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <p className="flex-1 min-w-0">
          <span className="block text-xs text-ink-soft">{t("returns.refund")}</span>
          <span className="text-xl font-bold">
            {money(refund)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
          </span>
        </p>
        <button className="btn btn-danger max-md:h-12 max-md:px-6" disabled={!canSubmit}>
          {t("returns.submit")}
        </button>
      </div>

      <dialog
        ref={dialog}
        onClose={() => !pending && setConfirming(false)}
        onCancel={(e) => pending && e.preventDefault()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-rule bg-sheet p-0 text-ink shadow-xl backdrop:bg-ink/40"
        aria-labelledby="return-confirm"
      >
        {confirming && (
          <div className="space-y-4 p-6">
            <p id="return-confirm" className="text-lg font-semibold leading-relaxed">
              {t("returns.confirm", { number: receiptNumber })}
            </p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg border border-rule px-4 py-3 text-sm">
              <dt className="text-ink-soft">{t("returns.intactBack")}</dt>
              <dd className="text-end tabular-nums">{fmtQty(pieces("intact"))}</dd>
              <dt className="text-ink-soft">{t("returns.damagedKept")}</dt>
              <dd className="text-end tabular-nums">{fmtQty(pieces("damaged"))}</dd>
              <dt className="mt-2 border-t border-rule pt-2 font-semibold text-stamp-red">{t("returns.refund")}</dt>
              <dd className="mt-2 border-t border-rule pt-2 text-end text-lg font-bold text-stamp-red tabular-nums">
                {money(refund)} {t("receipt.currency")}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-danger max-md:h-12 max-md:px-6" onClick={submit} disabled={pending} autoFocus>
                {pending ? "…" : t("returns.submit")}
              </button>
              <button type="button" className="btn btn-quiet max-md:h-12" onClick={() => setConfirming(false)} disabled={pending}>
                {t("common.back")}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}
