import { getTranslations } from "next-intl/server";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const t = await getTranslations("login");
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="sheet sheet-torn rounded-t-lg px-7 pt-8 shadow-[0_1px_0_var(--color-rule)]">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-ink-soft mt-1 mb-6 text-sm">{t("subtitle")}</p>
          <LoginForm />
        </div>
        <div className="mt-6 flex justify-center">
        </div>
      </div>
    </main>
  );
}
