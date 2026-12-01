import { BUSINESS_TIME_ZONE } from "./day";

// Arabic with Western digits (see docs/requirements.md, assumption A3).
const TAG = "ar-EG-u-nu-latn";

export function money(value: { toString(): string } | number) {
  return new Intl.NumberFormat(TAG, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(value.toString()),
  );
}

export function qty(value: number) {
  return new Intl.NumberFormat(TAG).format(value);
}

export function dateTime(value: Date) {
  return new Intl.DateTimeFormat(TAG, { dateStyle: "medium", timeStyle: "short", timeZone: BUSINESS_TIME_ZONE }).format(value);
}

export function time(value: Date) {
  return new Intl.DateTimeFormat(TAG, { timeStyle: "short", timeZone: BUSINESS_TIME_ZONE }).format(value);
}

/** A business day (YYYY-MM-DD) in words, e.g. "الثلاثاء، ١ ديسمبر ٢٠٢٦" with Western digits. */
export function dayLong(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(TAG, { dateStyle: "full", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
