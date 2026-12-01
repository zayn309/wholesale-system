import { getTranslations } from "next-intl/server";
import { Role } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createUser, resetPassword, toggleUserActive } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export default async function UsersPage() {
  const me = await requireUser(["ADMIN"]);
  const t = await getTranslations();
  const [users, locations] = await Promise.all([
    db.user.findMany({ include: { location: true }, orderBy: { id: "asc" } }),
    db.location.findMany({ where: { active: true }, orderBy: { id: "asc" } }),
  ]);

  return (
    <div className="max-w-5xl space-y-8">
      <section>
        <h1 className="text-2xl font-bold mb-4">{t("nav.users")}</h1>
        <div className="sheet rounded-lg overflow-x-auto">
          <table className="ledger">
            <thead>
              <tr>
                <th>{t("user.name")}</th>
                <th>{t("user.username")}</th>
                <th>{t("user.role")}</th>
                <th>{t("user.location")}</th>
                <th>{t("user.status")}</th>
                <th>{t("user.resetPassword")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.active ? undefined : "text-ink-soft"}>
                  <td>{u.name}</td>
                  <td><bdi dir="ltr">{u.username}</bdi></td>
                  <td>{t(`roles.${u.role}`)}</td>
                  <td>{u.location ? u.location.name : "—"}</td>
                  <td>
                    <form action={toggleUserActive}>
                      <input type="hidden" name="id" value={u.id} />
                      <button className="text-sm underline-offset-4 hover:underline disabled:no-underline" disabled={u.id === me.id}>
                        {u.active ? t("user.active") : t("user.disabled")}
                      </button>
                    </form>
                  </td>
                  <td className="min-w-56">
                    <ActionForm action={resetPassword} submitLabel={t("common.save")} className="flex gap-2 items-center">
                      <input type="hidden" name="id" value={u.id} />
                      <input name="password" type="password" minLength={6} className="field" dir="ltr" aria-label={t("user.newPassword")} placeholder={t("user.newPassword")} required />
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-semibold mb-3">{t("user.addTitle")}</h2>
        <ActionForm action={createUser} submitLabel={t("common.add")} className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-sm text-ink-soft">{t("user.name")}</span>
            <input name="name" className="field mt-1" required />
          </label>
          <label className="block">
            <span className="text-sm text-ink-soft">{t("user.username")}</span>
            <input name="username" className="field mt-1" dir="ltr" pattern="[a-zA-Z0-9._\-]{3,30}" required />
          </label>
          <label className="block">
            <span className="text-sm text-ink-soft">{t("user.password")}</span>
            <input name="password" type="password" minLength={6} className="field mt-1" dir="ltr" required />
          </label>
          <label className="block">
            <span className="text-sm text-ink-soft">{t("user.role")}</span>
            <select name="role" className="field mt-1">
              {Object.keys(Role).map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-sm text-ink-soft">{t("user.location")}</span>
            <select name="locationId" className="field mt-1">
              <option value="">—</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        </ActionForm>
      </section>
    </div>
  );
}
