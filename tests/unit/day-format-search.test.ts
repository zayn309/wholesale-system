import { describe, expect, it } from "vitest";
import { dayRange, parseDay, shiftDay, todayISO } from "@/lib/day";
import { dateTime, dayLong, money, qty, time } from "@/lib/format";
import { matchesAllWords, normalizeArabic } from "@/lib/search";

describe("business days (Egypt time)", () => {
  it("today is the Cairo date, not the UTC date", () => {
    // 23:30 UTC on 1 Dec is already 01:30 on 2 Dec in Cairo (UTC+2 in winter).
    expect(todayISO(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
    expect(todayISO(new Date("2026-12-01T21:30:00Z"))).toBe("2026-12-01");
  });

  it("winter day: midnight to midnight at UTC+2", () => {
    const r = dayRange("2026-12-01");
    expect(r.gte.toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(r.lt.toISOString()).toBe("2026-12-01T22:00:00.000Z");
  });

  it("summer day: midnight to midnight at UTC+3", () => {
    const r = dayRange("2026-07-15");
    expect(r.gte.toISOString()).toBe("2026-07-14T21:00:00.000Z");
    expect(r.lt.toISOString()).toBe("2026-07-15T21:00:00.000Z");
  });

  it("days when the clocks change are 23 or 25 hours long, with no gap or overlap", () => {
    const hours = (d: string) => (dayRange(d).lt.getTime() - dayRange(d).gte.getTime()) / 3_600_000;
    expect(hours("2026-04-24")).toBe(23); // summer time starts: Friday 24 April at 00:00
    expect(hours("2026-10-29")).toBe(25); // summer time ends: end of Thursday 29 October
    expect(hours("2026-10-30")).toBe(24);
    expect(dayRange("2026-04-24").lt).toEqual(dayRange("2026-04-25").gte);
    expect(dayRange("2026-10-29").lt).toEqual(dayRange("2026-10-30").gte);
  });

  it("parseDay accepts real dates only, otherwise today", () => {
    expect(parseDay("2026-02-28")).toBe("2026-02-28");
    expect(parseDay("2028-02-29")).toBe("2028-02-29"); // leap year
    for (const bad of ["2026-02-30", "2026-13-01", "26-1-1", "yesterday", "", undefined, "2026-12-01' OR 1=1"]) {
      expect(parseDay(bad)).toBe(todayISO());
    }
  });

  it("shiftDay moves across months and years", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("formatting (Arabic words, Western digits)", () => {
  it("money always has two decimals and Western digits", () => {
    expect(money(1234.5)).toMatch(/^1[,٬]234[.٫]50$/);
    expect(money({ toString: () => "99" })).toMatch(/^99[.٫]00$/);
    expect(money(0)).not.toMatch(/[٠-٩]/);
  });

  it("quantities use Western digits", () => {
    expect(qty(12)).toBe("12");
    expect(qty(1500)).not.toMatch(/[٠-٩]/);
  });

  it("times are shown in Cairo time", () => {
    // 10:00 UTC in December = 12:00 in Cairo.
    expect(time(new Date("2026-12-01T10:00:00Z"))).toMatch(/12:00/);
    expect(dateTime(new Date("2026-12-01T10:00:00Z"))).toMatch(/12:00/);
  });

  it("a business day in words keeps its own date", () => {
    const s = dayLong("2026-12-01");
    expect(s).toMatch(/1/);
    expect(s).toMatch(/2026/);
    expect(s).toMatch(/ديسمبر/);
  });
});

describe("Arabic search", () => {
  it("treats common spelling variants as the same", () => {
    expect(normalizeArabic("كرسى")).toBe(normalizeArabic("كرسي"));
    expect(normalizeArabic("أرز")).toBe(normalizeArabic("ارز"));
    expect(normalizeArabic("ترابيزة")).toBe(normalizeArabic("ترابيزه"));
    expect(normalizeArabic("كُرْسِي")).toBe("كرسي");
  });

  it("reads Arabic-Indic digits as Western digits", () => {
    expect(normalizeArabic("كرسي ٨٠")).toBe("كرسي 80");
  });

  it("matches when every word appears, in any order", () => {
    const hay = normalizeArabic("كرسي بلاستيك بمسند CH-101 مصنع النور");
    expect(matchesAllWords(hay, "النور كرسى")).toBe(true);
    expect(matchesAllWords(hay, "ch-101")).toBe(true);
    expect(matchesAllWords(hay, "كرسي خشب")).toBe(false);
    expect(matchesAllWords(hay, "   ")).toBe(false);
  });
});
