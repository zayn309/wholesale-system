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
  return new Intl.DateTimeFormat(TAG, { dateStyle: "medium", timeStyle: "short" }).format(value);
}
