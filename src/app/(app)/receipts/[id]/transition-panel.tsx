"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { transitionAction, type ActionState } from "@/app/actions";

type Action = { to: string; label: string; needsNote: boolean; danger: boolean };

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
}: {
  id: number;
  from: string;
  number: number;
  total: string;
  actions: Action[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ActionState>(null);
  const [chosen, setChosen] = useState<Action | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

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
            onClick={() => setChosen(a)}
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
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-rule bg-sheet p-0 text-ink shadow-xl backdrop:bg-ink/40"
        aria-labelledby="confirm-question"
      >
        {chosen && (
          <form
            className="space-y-5 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              const note = chosen.needsNote ? String(new FormData(e.currentTarget).get("note") ?? "").trim() : undefined;
              run(chosen, note);
            }}
          >
            <p id="confirm-question" className="text-lg font-semibold leading-relaxed">
              {question(chosen)}
            </p>
            {chosen.needsNote && (
              <label className="block">
                <span className="text-sm text-ink-soft">{t("receipt.reasonFor", { action: chosen.label })}</span>
                <textarea name="note" className="field mt-1" rows={3} required maxLength={500} autoFocus />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className={`${chosen.danger ? "btn btn-danger" : "btn"} max-md:h-12 max-md:px-6`}
                disabled={pending}
                autoFocus={!chosen.needsNote}
              >
                {pending ? "…" : chosen.label}
              </button>
              <button type="button" className="btn btn-quiet max-md:h-12" onClick={() => setChosen(null)} disabled={pending}>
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
