import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { money, qty } from "@/lib/format";
import { addStockMovement, saveProduct } from "@/app/actions";
import { ActionForm } from "@/components/action-form";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireUser(["MANAGER"]);
  const t = await getTranslations();
  const { edit } = await searchParams;

  const [products, totals, garages, factories] = await Promise.all([
    db.product.findMany({ orderBy: { code: "asc" }, include: { factory: true } }),
    db.stockMovement.groupBy({ by: ["productId"], _sum: { qty: true } }),
    db.location.findMany({ where: { type: "GARAGE", active: true }, orderBy: { id: "asc" } }),
    db.factory.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const total = new Map(totals.map((r) => [r.productId, r._sum.qty ?? 0]));
  const editing = products.find((p) => p.id === Number(edit));

  return (
    <div className="max-w-6xl space-y-10">
      <section>
        <h1 className="text-2xl font-bold mb-4">{t("nav.products")}</h1>
        <div className="sheet rounded-lg overflow-x-auto">
          <table className="ledger">
            <thead>
              <tr>
                <th>{t("product.code")}</th>
                <th>{t("product.name")}</th>
                <th>{t("product.factory")}</th>
                <th>{t("product.unit")}</th>
                <th className="num">{t("product.price")}</th>
                <th className="num">{t("product.totalStock")}</th>
                <th><span className="sr-only">{t("common.edit")}</span></th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr><td colSpan={7} className="text-center text-ink-soft py-8">{t("product.empty")}</td></tr>
              )}
              {products.map((p) => (
                <tr key={p.id}>
                  <td><bdi dir="ltr">{p.code}</bdi></td>
                  <td>{p.name}</td>
                  <td>{p.factory.name}</td>
                  <td>{p.unit}</td>
                  <td className="num">{money(p.price)}</td>
                  <td className="num">{qty(total.get(p.id) ?? 0)}</td>
                  <td className="text-end">
                    <a href={`/products?edit=${p.id}#product-form`} className="text-sm underline-offset-4 hover:underline">
                      {t("common.edit")}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section id="product-form">
          <h2 className="font-semibold mb-3">{editing ? t("product.editTitle", { code: editing.code }) : t("product.addTitle")}</h2>
          <ActionForm key={editing?.id ?? "new"} action={saveProduct} submitLabel={t("common.save")} className="grid gap-3 sm:grid-cols-2">
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label={t("product.code")} name="code" defaultValue={editing?.code} ltr required />
            <Field label={t("product.unit")} name="unit" defaultValue={editing?.unit ?? "قطعة"} required />
            <Field label={t("product.nameAr")} name="name" defaultValue={editing?.name} required />
            <label className="block">
              <span className="text-sm text-ink-soft">{t("product.factory")}</span>
              <input
                name="factory"
                list="factory-names"
                className="field mt-1"
                defaultValue={editing?.factory.name}
                placeholder={t("product.factoryHint")}
                maxLength={120}
                required
                autoComplete="off"
              />
              <datalist id="factory-names">
                {factories.map((f) => <option key={f.id} value={f.name} />)}
              </datalist>
            </label>
            <Field label={t("product.price")} name="price" type="number" step="0.01" min="0" defaultValue={editing?.price.toString()} ltr required />
          </ActionForm>
        </section>

        <section>
          <h2 className="font-semibold mb-3">{t("product.stockTitle")}</h2>
          <ActionForm action={addStockMovement} submitLabel={t("product.stockSubmit")} className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm text-ink-soft">{t("product.name")}</span>
              <select name="productId" className="field mt-1" required>
                {products.map((p) => <option key={p.id} value={p.id}>{`${p.code} — ${p.name}`}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm text-ink-soft">{t("receipt.source")}</span>
              <select name="locationId" className="field mt-1" required>
                {garages.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm text-ink-soft">{t("product.movementType")}</span>
              <select name="type" className="field mt-1">
                <option value="STOCK_IN">{t("movement.STOCK_IN")}</option>
                <option value="ADJUSTMENT">{t("movement.ADJUSTMENT")}</option>
              </select>
            </label>
            <Field label={t("product.qtyHint")} name="qty" type="number" step="1" ltr required />
            <div className="col-span-full">
              <Field label={t("common.note")} name="note" />
            </div>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}

function Field({ label, ltr, ...rest }: { label: string; ltr?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="text-sm text-ink-soft">{label}</span>
      <input className="field mt-1" dir={ltr ? "ltr" : undefined} {...rest} />
    </label>
  );
}
