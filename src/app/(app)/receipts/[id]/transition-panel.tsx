"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { transitionAction } from "@/app/actions";

type Action = { to: string; label: string; needsNote: boolean; danger: boolean };

export function TransitionPanel({ id, actions }: { id: number; actions: Action[] }) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState(transitionAction, null);
  const [chosen, setChosen] = useState<Action | null>(null);

  return (
    <section className="no-print mt-6 sheet rounded-lg p-5" aria-label={t("receipt.nextStep")}>
      <h2 className="font-semibold mb-3">{t("receipt.nextStep")}</h2>

      {chosen ? (
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="to" value={chosen.to} />
          <label className="block">
            <span className="text-sm text-ink-soft">{t("receipt.reasonFor", { action: chosen.label })}</span>
            <textarea name="note" className="field mt-1" rows={2} required maxLength={500} autoFocus />
          </label>
          <div className="flex gap-2">
            <button className={chosen.danger ? "btn btn-danger" : "btn"} disabled={pending}>
              {chosen.label}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setChosen(null)}>
              {t("common.back")}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) =>
            a.needsNote ? (
              <button
                key={a.to}
                type="button"
                className={a.danger ? "btn btn-danger" : "btn btn-quiet"}
                onClick={() => setChosen(a)}
              >
                {a.label}
              </button>
            ) : (
              <form key={a.to} action={formAction}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="to" value={a.to} />
                <button className="btn" disabled={pending}>{a.label}</button>
              </form>
            ),
          )}
        </div>
      )}

      {state?.error && (
        <p role="alert" className="mt-3 text-sm text-stamp-red">{t(`errors.${state.error}`, state.detail ?? {})}</p>
      )}
    </section>
  );
}
