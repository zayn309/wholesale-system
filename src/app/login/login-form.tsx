"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { login } from "../actions";

export function LoginForm() {
  const t = useTranslations();
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm text-ink-soft">{t("login.username")}</span>
        <input name="username" className="field mt-1" dir="ltr" autoComplete="username" required autoFocus />
      </label>
      <label className="block">
        <span className="text-sm text-ink-soft">{t("login.password")}</span>
        <input name="password" type="password" className="field mt-1" dir="ltr" autoComplete="current-password" required />
      </label>
      {state?.error && (
        <p role="alert" className="text-sm text-stamp-red">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button className="btn w-full" disabled={pending}>
        {t("login.submit")}
      </button>
    </form>
  );
}
