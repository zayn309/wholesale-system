import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { moveGarageAction, saveLocation } from "@/app/actions";
import { garageOrders } from "@/lib/garages";
import { ActionForm } from "@/components/action-form";

export default async function LocationsPage() {
  await requireUser(["ADMIN"]);
  const t = await getTranslations();
  const [locations, orders] = await Promise.all([
    db.location.findMany({ orderBy: [{ type: "desc" }, { id: "asc" }] }),
    garageOrders(),
  ]);
  const nameOf = new Map(locations.map((l) => [l.id, l.name]));
  const stores = locations.filter((l) => l.type === "STORE" && l.active);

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
        <h2 className="font-semibold">{t("location.garageOrderTitle")}</h2>
        <p className="text-sm text-ink-soft mt-1 mb-3">{t("location.garageOrderHint")}</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((store) => {
            const order = orders[store.id] ?? [];
            return (
              <div key={store.id} className="sheet rounded-lg p-4">
                <h3 className="font-semibold mb-2">{store.name}</h3>
                <ol className="space-y-1">
                  {order.map((garageId, i) => (
                    <li key={garageId} className="flex items-center gap-2">
                      <span className="w-5 text-ink-soft tabular-nums">{i + 1}.</span>
                      <span className="flex-1">{nameOf.get(garageId)}</span>
                      <form action={moveGarageAction} className="flex gap-1">
                        <input type="hidden" name="storeId" value={store.id} />
                        <input type="hidden" name="garageId" value={garageId} />
                        <button
                          name="direction"
                          value="up"
                          className="btn btn-quiet text-xs px-2 py-1"
                          disabled={i === 0}
                          aria-label={`${t("location.closer")}: ${nameOf.get(garageId)}`}
                        >
                          ↑ {t("location.closer")}
                        </button>
                        <button
                          name="direction"
                          value="down"
                          className="btn btn-quiet text-xs px-2 py-1"
                          disabled={i === order.length - 1}
                          aria-label={`${t("location.farther")}: ${nameOf.get(garageId)}`}
                        >
                          ↓ {t("location.farther")}
                        </button>
                      </form>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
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
