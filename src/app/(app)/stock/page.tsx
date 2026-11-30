import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { stockTable } from "@/lib/stock";
import { qty } from "@/lib/format";

export default async function StockPage() {
  await requireUser(["MANAGER"]);
  const t = await getTranslations();
  const { locations, products } = await stockTable();

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-bold mb-1">{t("nav.stock")}</h1>
      <p className="text-ink-soft text-sm mb-6">{t("stock.subtitle")}</p>
      <div className="sheet rounded-lg overflow-x-auto">
        <table className="ledger">
          <thead>
            <tr>
              <th>{t("product.code")}</th>
              <th>{t("product.name")}</th>
              {locations.map((l) => <th key={l.id} className="num">{l.name}</th>)}
              <th className="num">{t("stock.total")}</th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 && (
              <tr><td colSpan={locations.length + 3} className="text-center text-ink-soft py-8">{t("product.empty")}</td></tr>
            )}
            {products.map((p) => {
              const sum = p.perLocation.reduce((a, b) => a + b, 0);
              return (
                <tr key={p.id}>
                  <td><bdi dir="ltr">{p.code}</bdi></td>
                  <td>{p.name}</td>
                  {p.perLocation.map((q, i) => (
                    <td key={i} className={`num ${q <= 0 ? "text-stamp-red" : ""}`}>{qty(q)}</td>
                  ))}
                  <td className="num font-semibold">{qty(sum)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
