// Business days: a "day" is a calendar day in Egypt time, whatever the server's clock zone is.
// See docs/requirements.md, decisions log (2026-12-01).
export const BUSINESS_TIME_ZONE = "Africa/Cairo";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in business time, as YYYY-MM-DD. */
export function todayISO(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(now);
}

/** A valid YYYY-MM-DD from the URL, or today. */
export function parseDay(value: string | undefined) {
  if (value && ISO_DAY.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d) return value;
  }
  return todayISO();
}

/** The same day moved by n days (n may be negative). */
export function shiftDay(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** How far business time is ahead of UTC at a given instant, in ms. */
function zoneOffset(at: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: BUSINESS_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(at))
      .map((p) => [p.type, p.value]),
  );
  const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUTC - Math.floor(at / 1000) * 1000;
}

/** The instant a business day starts (handles summer time). */
function startOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const midnightUTC = Date.UTC(y, m - 1, d);
  const guess = midnightUTC - zoneOffset(midnightUTC);
  return new Date(midnightUTC - zoneOffset(guess));
}

/** [start, end) of a business day, for database filters: { gte: start, lt: end }. */
export function dayRange(day: string) {
  return { gte: startOf(day), lt: startOf(shiftDay(day, 1)) };
}
