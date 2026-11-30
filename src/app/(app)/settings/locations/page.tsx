import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { saveLocation } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export default async function LocationsPage() {
  await requireUser(["ADMIN"]);
  const t = await getTranslations();
  const locations = await db.location.findMany({ orderBy: [{ type: "desc" }, { id: "asc" }] });

  return (
    <div className="max-w-3xl space-y-8">
      <section>
        <h1 className="text-2xl font-bold mb-4">{t("nav.locations")}</h1>
        <div className="sheet rounded-lg">
          <table className="ledger">
            <thead>
              <tr>
                <th>{t("location.name")}</th>
                <th>{t("location.type")}</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  <td>{t(`location.${l.type}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="font-semibold mb-3">{t("location.addTitle")}</h2>
        <ActionForm action={saveLocation} submitLabel={t("common.add")} className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm text-ink-soft">{t("location.name")}</span>
            <input name="name" className="field mt-1" required />
          </label>
          <label className="block">
            <span className="text-sm text-ink-soft">{t("location.type")}</span>
            <select name="type" className="field mt-1">
              <option value="GARAGE">{t("location.GARAGE")}</option>
              <option value="STORE">{t("location.STORE")}</option>
            </select>
          </label>
        </ActionForm>
      </section>
    </div>
  );
}
