"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { transitionAction, type ActionState } from "@/app/actions";
import { qty as fmtQty } from "@/lib/format";

type Action = { to: string; label: string; needsNote: boolean; danger: boolean };
export type LoadItem = { productId: number; name: string; code: string; factory: string; qty: number };

/** Keeps a product code left-to-right inside an Arabic sentence, even as plain text. */
const isolate = (s: string) => `⁦${s}⁩`;

/**
 * The buttons that move a receipt to its next step. Every step asks first in a
 * confirmation window ("are you sure…?", worded for that step); steps that need
 * a reason (mismatch, cancel) ask for it in the same window. After it goes
 * through, the page shows a green confirmation.
 */
export function TransitionPanel({
  id,
  from,
  number,
  total,
  actions,
  items = [],
}: {
  id: number;
  from: string;
  number: number;
  total: string;
  actions: Action[];
  /** The receipt's lines, for writing the mismatch details automatically. */
  items?: LoadItem[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ActionState>(null);
  const [chosen, setChosen] = useState<Action | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // Mismatch at loading: what was actually found per item, plus anything else worth saying.
  const [found, setFound] = useState<Record<number, string>>({});
  const [extra, setExtra] = useState("");
  const isMismatch = chosen?.to === "MISMATCH" && items.length > 0;

  const foundOf = (i: LoadItem) => {
    const raw = found[i.productId];
    if (raw === undefined || raw === "") return i.qty;
    return Math.max(0, Math.floor(Number(raw)) || 0);
  };
  /** The note written automatically from the counts: one line per item that differs. */
  const lines = items
    .filter((i) => foundOf(i) !== i.qty)
    .map((i) => {
      const f = foundOf(i);
      return t(f < i.qty ? "mismatch.lineShort" : "mismatch.lineExtra", {
        name: i.name,
        code: isolate(i.code),
        factory: i.factory,
        expected: fmtQty(i.qty),
        found: fmtQty(f),
        diff: fmtQty(Math.abs(f - i.qty)),
      });
    });
  const autoNote = [
    ...(lines.length ? [t("mismatch.heading"), ...lines.map((l) => `• ${l}`)] : []),
    ...(extra.trim() ? [t("mismatch.details", { text: extra.trim() })] : []),
  ].join("\n");

  function pick(a: Action | null) {
    setFound({});
    setExtra("");
    setChosen(a);
  }

  const question = (a: Action) => t(`confirm.${from}_${a.to}`, { number, total });

  // Open the confirmation as a real modal (keyboard focus stays inside, Escape closes).
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (chosen && !d.open) d.showModal();
    if (!chosen && d.open) d.close();
  }, [chosen]);

  function run(a: Action, note?: string) {
    setError(null);
    const form = new FormData();
    form.set("id", String(id));
    form.set("to", a.to);
    if (note) form.set("note", note);
    if (a.to === "MISMATCH" && items.length > 0) {
      form.set("counts", JSON.stringify(Object.fromEntries(items.map((i) => [i.productId, foundOf(i)]))));
    }
    start(async () => {
      const res = await transitionAction(null, form);
      if (!res?.ok) {
        setChosen(null);
        return setError(res);
      }
      setChosen(null);
      // The page reloads with the new status and shows the green confirmation.
      router.replace(`/receipts/${id}?done=${from}_${a.to}`);
    });
  }

  return (
    <section className="no-print mt-6 sheet rounded-lg p-5" aria-label={t("receipt.nextStep")}>
      <h2 className="font-semibold mb-3">{t("receipt.nextStep")}</h2>

      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button
            key={a.to}
            type="button"
            className={a.danger ? "btn btn-danger" : a.needsNote ? "btn btn-quiet" : "btn"}
            onClick={() => pick(a)}
            disabled={pending}
          >
            {a.label}
          </button>
        ))}
      </div>

      {/* Confirmation window for every step. Steps that need a reason ask for it here. */}
      <dialog
        ref={dialog}
        onClose={() => setChosen(null)}
        className={`m-auto ${isMismatch ? "w-[min(34rem,calc(100vw-1rem))]" : "w-[min(26rem,calc(100vw-2rem))]"} rounded-xl border border-rule bg-sheet p-0 text-ink shadow-xl backdrop:bg-ink/40`}
        aria-labelledby="confirm-question"
      >
        {chosen && (
          <form
            className="space-y-5 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (isMismatch) {
                if (autoNote) run(chosen, autoNote);
                return;
              }
              const note = chosen.needsNote ? String(new FormData(e.currentTarget).get("note") ?? "").trim() : undefined;
              run(chosen, note);
            }}
          >
            <p id="confirm-question" className="text-lg font-semibold leading-relaxed">
              {question(chosen)}
            </p>
            {isMismatch && (
              <div className="space-y-3">
                <p className="text-sm text-ink-soft">{t("mismatch.hint")}</p>
                <ul className="max-h-[40vh] space-y-2 overflow-y-auto">
                  {items.map((i) => {
                    const off = foundOf(i) !== i.qty;
                    return (
                      <li
                        key={i.productId}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${off ? "border-stamp-red" : "border-rule"}`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{i.name}</p>
                          <p className="text-xs text-ink-soft">
                            <bdi dir="ltr">{i.code}</bdi> · {i.factory}
                          </p>
                          <p className="text-sm">
                            {t("mismatch.onReceipt")} <span className="font-semibold">{fmtQty(i.qty)}</span>
                          </p>
                        </div>
                        <label className="w-20 shrink-0">
                          <span className="block text-center text-xs text-ink-soft" aria-hidden>{t("mismatch.foundLabel")}</span>
                          <span className="sr-only">{t("mismatch.foundFor", { name: i.name })}</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={found[i.productId] ?? String(i.qty)}
                            onChange={(e) => setFound((c) => ({ ...c, [i.productId]: e.target.value }))}
                            onWheel={(e) => e.currentTarget.blur()}
                            className={`field text-center text-lg ${off ? "font-bold text-stamp-red" : ""}`}
                          />
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <label className="block">
                  <span className="text-sm text-ink-soft">{t("mismatch.extra")}</span>
                  <textarea
                    className="field mt-1"
                    rows={2}
                    maxLength={500}
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                  />
                </label>
                <div className="rounded-lg bg-paper px-3 py-2 text-sm">
                  <p className="mb-1 text-xs text-ink-soft">{t("mismatch.preview")}</p>
                  {autoNote ? (
                    <p className="whitespace-pre-line">{autoNote}</p>
                  ) : (
                    <p className="text-stamp-red">{t("mismatch.empty")}</p>
                  )}
                </div>
              </div>
            )}
            {chosen.needsNote && !isMismatch && (
              <label className="block">
                <span className="text-sm text-ink-soft">{t("receipt.reasonFor", { action: chosen.label })}</span>
                <textarea name="note" className="field mt-1" rows={3} required maxLength={500} autoFocus />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className={`${chosen.danger ? "btn btn-danger" : "btn"} max-md:h-12 max-md:px-6`}
                disabled={pending || (isMismatch && !autoNote)}
                autoFocus={!chosen.needsNote}
              >
                {pending ? "…" : chosen.label}
              </button>
              <button type="button" className="btn btn-quiet max-md:h-12" onClick={() => pick(null)} disabled={pending}>
                {t("common.back")}
              </button>
            </div>
          </form>
        )}
      </dialog>

      {error?.error && (
        <p role="alert" className="mt-3 text-sm text-stamp-red">{t(`errors.${error.error}`, error.detail ?? {})}</p>
      )}
    </section>
  );
}
