import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { navFor } from "@/lib/nav";
import { logout } from "../actions";
import { NavLinks } from "@/components/nav-links";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations();
  const items = navFor(user.role).map((n) => ({ href: n.href, label: t(`nav.${n.key}`) }));

  return (
    <div className="min-h-screen md:grid md:grid-cols-[14rem_1fr]">
      <aside className="no-print border-b md:border-b-0 md:border-e border-rule bg-sheet/60 md:min-h-screen flex flex-wrap md:flex-col md:flex-nowrap items-center md:items-stretch">
        <div className="flex-1 min-w-0 px-5 py-3 md:py-5 md:flex-none">
          <p className="font-bold md:text-lg leading-tight">{t("app.name")}</p>
          <p className="text-sm text-ink-soft md:mt-1 truncate">
            {user.name} <span aria-hidden>/</span> {t(`roles.${user.role}`)}
          </p>
        </div>
        <div className="w-full order-last md:order-none">
          <NavLinks items={items} />
        </div>
        <div className="md:mt-auto px-5 py-3 md:py-5 flex gap-2 flex-wrap">
          <form action={logout}>
            <button className="btn btn-quiet text-sm">{t("nav.logout")}</button>
          </form>
        </div>
      </aside>
      <main className="px-5 py-6 md:px-10 md:py-8 min-w-0">{children}</main>
    </div>
  );
}
