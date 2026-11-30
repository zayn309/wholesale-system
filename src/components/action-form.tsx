"use client";

import { useActionState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { ActionState } from "@/app/actions";

/** A form bound to a server action, showing its error or a saved message. */
export function ActionForm({
  action,
  submitLabel,
  savedLabel,
  className,
  children,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submitLabel: string;
  savedLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      <div className="flex items-center gap-3 col-span-full">
        <button className="btn" disabled={pending}>{submitLabel}</button>
        <p aria-live="polite" className="text-sm">
          {state?.error && <span className="text-stamp-red">{t(`errors.${state.error}`, state.detail ?? {})}</span>}
          {state?.ok && <span className="text-stamp-green">{savedLabel ?? t("common.saved")}</span>}
        </p>
      </div>
    </form>
  );
}
