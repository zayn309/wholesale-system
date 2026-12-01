/**
 * Arabic-friendly text matching for product search.
 * People type the same word in different ways (كرسى / كرسي, أرز / ارز, ٨٠ / 80),
 * so both the query and the text are normalised before comparing.
 */
export function normalizeArabic(text: string) {
  return text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "") // harakat and tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits → 0-9
    .replace(/\s+/g, " ")
    .trim();
}

/** True when every word of the query appears somewhere in the (already normalised) haystack. */
export function matchesAllWords(haystack: string, query: string) {
  const words = normalizeArabic(query).split(" ").filter(Boolean);
  return words.length > 0 && words.every((w) => haystack.includes(w));
}
