"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { correctReceiptAction, createReceiptAction, type ActionState } from "@/app/actions";
import { money, qty as fmtQty } from "@/lib/format";
import { matchesAllWords, normalizeArabic } from "@/lib/search";
import { allocate } from "@/lib/allocate";

type Opt = { id: number; name: string };
type Product = { id: number; code: string; name: string; factory: string; unit: string; price: number };
type Line = { productId: number; qty: number };

export function ReceiptForm(props: {
  stores: Opt[];
  garages: Opt[];
  defaultStoreId?: number;
  products: Product[];
  stock: Record<string, number>;
  /** Each store's garages, closest first. */
  garageOrders: Record<number, number[]>;
  initial?: { storeId: number; garageId: number; lines: Line[]; buyerName?: string; buyerPhone?: string };
  /** The sales assistant can't open receipts, so after issuing one they get a fresh form. */
  stayOnForm?: boolean;
  /** Set when issuing a corrected receipt for a loading-area mismatch. */
  correction?: {
    oldId: number;
    oldNumber: number;
    previousTotal: number;
    /** The old receipt's garage and items, to work out what the correction takes off (عجز). */
    oldGarageId: number;
    oldItems: Line[];
  };
}) {
  const { initial, correction } = props;
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<ActionState>(null);
  // Issuing a receipt (new or corrected) asks first in a confirmation window.
  const [confirming, setConfirming] = useState<FormData | null>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = confirmDialog.current;
    if (!d) return;
    if (confirming && !d.open) d.showModal();
    if (!confirming && d.open) d.close();
  }, [confirming]);

  const [storeId, setStoreId] = useState(initial?.storeId ?? props.defaultStoreId ?? 0);
  const [garageId, setGarageId] = useState(initial?.garageId ?? props.garages[0]?.id ?? 0);
  const [lines, setLines] = useState<Line[]>(initial?.lines ?? []);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(props.products.map((p) => [p.id, p])), [props.products]);
  // A new order takes stock from any garage (the system picks), so "available" is the
  // total over the store's garages. A correction stays on its one garage.
  const storeGarages = props.garageOrders[storeId] ?? props.garages.map((g) => g.id);
  const stockIn = (productId: number, garage: number) => props.stock[`${productId}:${garage}`] ?? 0;
  const available = (productId: number) =>
    correction ? stockIn(productId, garageId) : storeGarages.reduce((sum, g) => sum + stockIn(productId, g), 0);

  // Each product's searchable text: code, name and factory, normalised once.
  const searchIndex = useMemo(
    () => props.products.map((p) => ({ p, text: normalizeArabic(`${p.code} ${p.name} ${p.factory}`) })),
    [props.products],
  );
  const matches = useMemo(() => {
    if (!search.trim()) return [];
    return searchIndex
      .filter(({ text }) => matchesAllWords(text, search))
      .map(({ p }) => p)
      .slice(0, 8);
  }, [search, searchIndex]);

  // On a PC, keep the cursor in the search box. On a phone, don't pop the
  // keyboard up on load or after each item: the assistant is looking at the list.
  const isWide = () => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
  useEffect(() => {
    if (isWide()) searchRef.current?.focus();
  }, []);

  function addProduct(p: Product) {
    setLines((ls) =>
      ls.some((l) => l.productId === p.id)
        ? ls.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l))
        : [...ls, { productId: p.id, qty: 1 }],
    );
    setSearch("");
    if (isWide()) searchRef.current?.focus();
    else searchRef.current?.blur();
  }

  const setQty = (productId: number, q: number) =>
    setLines((ls) => ls.map((x) => (x.productId === productId ? { ...x, qty: Math.max(1, Math.floor(q) || 1) } : x)));
  const removeLine = (productId: number) => setLines((ls) => ls.filter((x) => x.productId !== productId));

  const total = lines.reduce((s, l) => s + (byId.get(l.productId)?.price ?? 0) * l.qty, 0);
  const shortLines = lines.filter((l) => l.qty > available(l.productId));
  const canSubmit = lines.length > 0 && storeId && (garageId || !correction) && shortLines.length === 0 && !pending;

  // Preview of how the system will split the order (the server decides again on submit).
  const plan = useMemo(
    () => (correction || lines.length === 0 ? null : allocate(lines, storeGarages, stockIn)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [correction, lines, storeGarages, props.stock],
  );
  const garageName = (id: number) => props.garages.find((g) => g.id === id)?.name ?? "";

  // عجز: what the correction takes off each item of the old receipt. Ticked by default,
  // since a piece the garage has goes to loading instead of being corrected (2026-12-02).
  const [notShort, setNotShort] = useState<Set<number>>(new Set());
  const reductions = (correction?.oldItems ?? [])
    .map((o) => {
      const now = garageId === correction?.oldGarageId ? (lines.find((l) => l.productId === o.productId)?.qty ?? 0) : 0;
      return { productId: o.productId, qty: o.qty - now };
    })
    .filter((r) => r.qty > 0);
  const shortages = reductions.filter((r) => !notShort.has(r.productId));
  const shortPieces = shortages.reduce((s, r) => s + r.qty, 0);
  const productName = (id: number) => byId.get(id)?.name ?? `#${id}`;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;
    setConfirming(new FormData(e.currentTarget));
  }

  function submit(form: FormData) {
    setError(null);
    const payload = {
      storeId,
      sourceLocationId: garageId,
      buyerName: String(form.get("buyerName") ?? ""),
      buyerPhone: String(form.get("buyerPhone") ?? ""),
      note: String(form.get("note") ?? ""),
      items: lines,
    };
    start(async () => {
      if (correction) {
        const res = await correctReceiptAction(correction.oldId, payload, String(form.get("reason") ?? ""), shortages);
        setConfirming(null);
        if (!res?.ok || !res.id) return setError(res);
        return router.push(`/receipts/${res.id}?corrected=1`);
      }
      const { sourceLocationId: _ignored, ...order } = payload;
      void _ignored;
      const res = await createReceiptAction(order);
      setConfirming(null);
      if (!res?.ok || !res.receipts?.length) return setError(res);
      // The assistant can't open receipts, and several receipts have no single page: stay on the form.
      if (props.stayOnForm || res.receipts.length > 1)
        router.push(`/receipts/new?created=${res.receipts.map((r) => r.number).join(",")}`);
      else router.push(`/receipts/${res.receipts[0].id}?new=1`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <label className={`block ${correction ? "" : "max-lg:col-span-2"}`}>
          <span className="text-sm text-ink-soft">{t("receipt.store")}</span>
          <select className="field mt-1" value={storeId} onChange={(e) => setStoreId(Number(e.target.value))}>
            {props.stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        {/* Only a correction picks its garage; for a new order the system picks. */}
        {correction && (
          <label className="block">
            <span className="text-sm text-ink-soft">{t("receipt.source")}</span>
            <select className="field mt-1" value={garageId} onChange={(e) => setGarageId(Number(e.target.value))}>
              {props.garages.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="text-sm text-ink-soft">{t("receipt.buyerName")}</span>
          <input name="buyerName" className="field mt-1" maxLength={120} defaultValue={initial?.buyerName} />
        </label>
        <label className="block">
          <span className="text-sm text-ink-soft">{t("receipt.buyerPhone")}</span>
          <input name="buyerPhone" className="field mt-1" dir="ltr" inputMode="tel" maxLength={40} defaultValue={initial?.buyerPhone} />
        </label>
      </div>

      <div className="sheet rounded-lg">
        <div className="relative p-4 border-b border-rule">
          <label htmlFor="product-search" className="sr-only">{t("receipt.searchProduct")}</label>
          <input
            id="product-search"
            ref={searchRef}
            className="field"
            placeholder={t("receipt.searchProduct")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0]) addProduct(matches[0]);
              }
            }}
            autoComplete="off"
            enterKeyHint="search"
          />
          {matches.length > 0 && (
            <ul className="absolute inset-x-4 z-10 mt-1 sheet rounded-md shadow-lg max-h-80 overflow-auto" role="listbox">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="w-full text-start px-3 py-3 md:py-2 hover:bg-paper flex justify-between gap-4 border-b border-rule last:border-b-0 md:border-b-0"
                    onClick={() => addProduct(p)}
                  >
                    <span className="min-w-0">
                      <span className="block">{p.name}</span>
                      <span className="block text-sm text-ink-soft">
                        <bdi dir="ltr">{p.code}</bdi> · <span className="text-stamp">{p.factory}</span>
                      </span>
                    </span>
                    <span className="text-sm text-ink-soft whitespace-nowrap self-center">
                      {t("receipt.available")}: {fmtQty(available(p.id))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="p-8 text-center text-ink-soft">{t("receipt.noLines")}</p>
        ) : (
          <>
          {/* Phone: one card per item, with big +/- buttons. */}
          <ul className="md:hidden divide-y divide-rule">
            {lines.map((l) => {
              const p = byId.get(l.productId)!;
              const short = l.qty > available(l.productId);
              return (
                <li key={l.productId} className={`p-4 ${short ? "bg-[#fdf0ef]" : ""}`}>
                  <div className="flex justify-between gap-3">
                    <p className="font-medium leading-snug">
                      {p.name}
                      <span className="block text-sm text-ink-soft font-normal">
                        <bdi dir="ltr">{p.code}</bdi> · {p.factory}
                      </span>
                    </p>
                    <button
                      type="button"
                      className="text-sm text-stamp-red px-2 -me-2 h-9 shrink-0"
                      onClick={() => removeLine(l.productId)}
                    >
                      {t("receipt.removeLine")}
                    </button>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="flex items-center" role="group" aria-label={`${t("receipt.qty")} ${p.name}`}>
                      <button
                        type="button"
                        className="size-11 rounded-s-md border border-rule bg-sheet text-xl font-bold disabled:opacity-40"
                        aria-label={t("receipt.decrease")}
                        disabled={l.qty <= 1}
                        onClick={() => setQty(l.productId, l.qty - 1)}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        onWheel={(e) => e.currentTarget.blur()}
                        inputMode="numeric"
                        min={1}
                        className="h-11 w-16 border-y border-rule bg-sheet text-center text-lg font-semibold"
                        aria-label={t("receipt.qty")}
                        value={l.qty}
                        onChange={(e) => setQty(l.productId, Number(e.target.value))}
                      />
                      <button
                        type="button"
                        className="size-11 rounded-e-md border border-rule bg-sheet text-xl font-bold"
                        aria-label={t("receipt.increase")}
                        onClick={() => setQty(l.productId, l.qty + 1)}
                      >
                        +
                      </button>
                    </div>
                    <div className="text-end">
                      <p className="font-semibold">{money(p.price * l.qty)}</p>
                      <p className="text-xs text-ink-soft">
                        {money(p.price)} × {fmtQty(l.qty)}
                      </p>
                    </div>
                  </div>
                  <p className={`mt-2 text-xs ${short ? "text-stamp-red font-semibold" : "text-ink-soft"}`}>
                    {t("receipt.available")}: {fmtQty(available(l.productId))}
                  </p>
                </li>
              );
            })}
          </ul>

          <div className="hidden md:block overflow-x-auto">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("receipt.product")}</th>
                  <th className="num">{t("receipt.available")}</th>
                  <th className="num w-32">{t("receipt.qty")}</th>
                  <th className="num">{t("receipt.unitPrice")}</th>
                  <th className="num">{t("receipt.lineTotal")}</th>
                  <th><span className="sr-only">{t("receipt.removeLine")}</span></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const p = byId.get(l.productId)!;
                  const short = l.qty > available(l.productId);
                  return (
                    <tr key={l.productId} className={short ? "bg-[#fdf0ef]" : undefined}>
                      <td>
                        <bdi className="inline-block text-ink-soft me-2" dir="ltr">{p.code}</bdi>
                        {p.name}
                        <span className="block text-xs text-ink-soft">{p.factory}</span>
                      </td>
                      <td className={`num ${short ? "text-stamp-red font-semibold" : "text-ink-soft"}`}>
                        {fmtQty(available(l.productId))}
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          onWheel={(e) => e.currentTarget.blur()}
                          min={1}
                          className="field text-end"
                          aria-label={`${t("receipt.qty")} ${p.name}`}
                          value={l.qty}
                          onChange={(e) => setQty(l.productId, Number(e.target.value))}
                        />
                      </td>
                      <td className="num">{money(p.price)}</td>
                      <td className="num font-medium">{money(p.price * l.qty)}</td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="text-sm text-stamp-red hover:underline"
                          onClick={() => removeLine(l.productId)}
                        >
                          {t("receipt.removeLine")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}

        <div className="max-md:hidden flex items-baseline justify-between gap-4 px-4 py-4 border-t-2 border-ink">
          <span className="text-ink-soft">{t("receipt.total")}</span>
          <span className="text-2xl font-bold">
            {money(total)} <span className="text-base font-medium text-ink-soft">{t("receipt.currency")}</span>
          </span>
        </div>
        {correction && <Difference previous={correction.previousTotal} next={total} />}
      </div>

      {correction && reductions.length > 0 && (
        <fieldset className="rounded-lg border-2 border-stamp-red bg-sheet p-4 text-sm">
          <legend className="px-1 font-semibold text-stamp-red">{t("shortage.title")}</legend>
          <p className="text-ink-soft">{t("shortage.hint")}</p>
          <ul className="mt-3 space-y-2">
            {reductions.map((r) => (
              <li key={r.productId}>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 shrink-0"
                    checked={!notShort.has(r.productId)}
                    onChange={(e) =>
                      setNotShort((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.delete(r.productId);
                        else next.add(r.productId);
                        return next;
                      })
                    }
                  />
                  <span>{t("shortage.line", { name: productName(r.productId), qty: fmtQty(r.qty) })}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {correction ? (
        <label className="block">
          <span className="text-sm text-ink-soft">{t("correction.reason")}</span>
          <textarea name="reason" className="field mt-1" rows={2} maxLength={500} required />
        </label>
      ) : (
        <label className="block">
          <span className="text-sm text-ink-soft">{t("common.note")}</span>
          <textarea name="note" className="field mt-1" rows={2} maxLength={500} />
        </label>
      )}

      {plan?.ok && plan.receipts.length > 0 && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${plan.receipts.length > 1 ? "border-amber bg-[#fdf6ea]" : "border-rule bg-sheet"}`}
        >
          {plan.receipts.length === 1 ? (
            <p>{t("receipt.planOne", { garage: garageName(plan.receipts[0].garageId) })}</p>
          ) : (
            <>
              <p className="font-semibold text-amber">{t("receipt.planMany", { count: plan.receipts.length })}</p>
              <ul className="mt-1 space-y-0.5">
                {plan.receipts.map((r) => (
                  <li key={r.garageId}>
                    {garageName(r.garageId)}: {r.lines.map((l) => `${byId.get(l.productId)?.name} × ${fmtQty(l.qty)}`).join("، ")}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-ink-soft">{t("receipt.planPaySeparately")}</p>
            </>
          )}
        </div>
      )}
      {shortLines.length > 0 && (
        <p role="alert" className="text-stamp-red text-sm">
          {correction ? t("receipt.shortWarning") : t("receipt.shortWarningAll")}
        </p>
      )}
      {error?.error && (
        <p role="alert" className="text-stamp-red text-sm">
          {t(`errors.${error.error}`, error.detail ?? {})}
        </p>
      )}

      {/* On a phone this bar stays at the bottom of the screen with the total. */}
      <div className="sticky bottom-0 z-20 -mx-5 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-paper/95 backdrop-blur border-t border-rule md:static md:mx-0 md:p-0 md:bg-transparent md:border-0 md:backdrop-blur-none flex items-center gap-3">
        <p className="md:hidden flex-1 min-w-0">
          <span className="block text-xs text-ink-soft">
            {t("receipt.total")} · {fmtQty(lines.length)} {t("receipt.itemCount")}
          </span>
          <span className="text-xl font-bold">
            {money(total)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
          </span>
        </p>
        <button className="btn max-md:h-12 max-md:px-6" disabled={!canSubmit}>
          {correction ? t("correction.submit") : t("receipt.generate")}
        </button>
        <p className="hidden md:block text-sm text-ink-soft self-center">
          {correction ? t("correction.hint", { number: correction.oldNumber }) : t("receipt.generateHint")}
        </p>
      </div>

      <dialog
        ref={confirmDialog}
        onClose={() => !pending && setConfirming(null)}
        onCancel={(e) => pending && e.preventDefault()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-rule bg-sheet p-0 text-ink shadow-xl backdrop:bg-ink/40"
        aria-labelledby="issue-confirm"
      >
        {confirming && (
          <div className="space-y-4 p-6">
            <p id="issue-confirm" className="text-lg font-semibold leading-relaxed">
              {correction ? t("correction.confirm", { number: correction.oldNumber }) : t("receipt.confirmGenerate")}
            </p>
            <div className="rounded-lg border border-rule">
              <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                <span className="text-ink-soft">
                  {t("receipt.total")} · {fmtQty(lines.length)} {t("receipt.itemCount")}
                </span>
                <span className="text-xl font-bold">
                  {money(total)} <span className="text-sm font-medium text-ink-soft">{t("receipt.currency")}</span>
                </span>
              </div>
              {correction && <Difference previous={correction.previousTotal} next={total} />}
            </div>
            {correction && shortPieces > 0 && (
              <p className="text-sm font-semibold text-stamp-red">
                {t("shortage.confirm", {
                  count: shortPieces,
                  items: shortages.map((s) => `${productName(s.productId)} × ${fmtQty(s.qty)}`).join("، "),
                })}
              </p>
            )}
            {/* A split order becomes several receipts, each paid separately: say so before issuing. */}
            {!correction && plan?.ok && plan.receipts.length > 1 && (
              <p className="text-sm font-semibold text-amber">{t("receipt.confirmSplit", { count: plan.receipts.length })}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn max-md:h-12 max-md:px-6"
                onClick={() => submit(confirming)}
                disabled={pending}
                autoFocus
              >
                {pending ? "…" : correction ? t("correction.submit") : t("receipt.generate")}
              </button>
              <button type="button" className="btn btn-quiet max-md:h-12" onClick={() => setConfirming(null)} disabled={pending}>
                {t("common.back")}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}

/** Shows what the cashier must collect or refund on a corrected receipt. */
function Difference({ previous, next }: { previous: number; next: number }) {
  const t = useTranslations("correction");
  const diff = Math.round((next - previous) * 100) / 100;
  const tone = diff > 0 ? "text-stamp" : diff < 0 ? "text-stamp-red" : "text-ink-soft";
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 pb-4 text-sm">
      <dt className="text-ink-soft">{t("previousTotal")}</dt>
      <dd className="text-end">{money(previous)}</dd>
      <dt className={`font-semibold ${tone}`}>
        {diff > 0 ? t("collect") : diff < 0 ? t("refund") : t("noDifference")}
      </dt>
      <dd className={`text-end font-semibold ${tone}`}>{money(Math.abs(diff))}</dd>
    </dl>
  );
}
