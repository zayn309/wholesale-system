import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { shiftDay, todayISO } from "@/lib/day";
import { dayLong } from "@/lib/format";

/**
 * Pick a day (and, for the manager, a store). Plain GET form so it works without JavaScript.
 * Arrows move one day back or forward; the next-day arrow stops at today.
 */
export async function DayPicker({
  path,
  day,
  storeId,
  stores,
  canPick,
}: {
  path: string;
  day: string;
  storeId?: number;
  stores: { id: number; name: string }[];
  canPick: boolean;
}) {
  const t = await getTranslations("daily");
  const today = todayISO();
  const href = (d: string) => {
    const q = new URLSearchParams({ date: d });
    if (canPick && storeId) q.set("store", String(storeId));
    return `${path}?${q}`;
  };

  return (
    <form method="get" action={path} className="no-print flex flex-wrap items-end gap-2">
      {/* In RTL the "previous day" arrow sits on the right. */}
      <Link href={href(shiftDay(day, -1))} className="btn btn-quiet" aria-label={t("prevDay")}>
        →
      </Link>
      <label className="block">
        <span className="sr-only">{t("date")}</span>
        <input type="date" name="date" defaultValue={day} max={today} className="field" required />
      </label>
      {day < today ? (
        <Link href={href(shiftDay(day, 1))} className="btn btn-quiet" aria-label={t("nextDay")}>
          ←
        </Link>
      ) : (
        <span className="btn btn-quiet opacity-40" aria-hidden="true">←</span>
      )}
      {canPick && (
        <label className="block">
          <span className="sr-only">{t("store")}</span>
          <select name="store" defaultValue={storeId ?? ""} className="field">
            <option value="">{t("allStores")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      )}
      <button className="btn">{t("show")}</button>
      {day !== today && (
        <Link href={href(today)} className="btn btn-quiet">{t("today")}</Link>
      )}
      <p className="basis-full text-sm text-ink-soft">{dayLong(day)}</p>
    </form>
  );
}
