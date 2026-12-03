import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Server actions read the session cookie through next/headers: give them a cookie jar we control.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { db } from "@/lib/db";
import { SESSION_COOKIE, signSession, verifySession } from "@/lib/session";
import {
  correctReceiptAction,
  createReceiptAction,
  createReturnAction,
  login,
  logout,
  transitionAction,
} from "@/app/actions";
import { makeWorld, PASSWORD, receiptAt, type World } from "../fixtures";

let w: World;
beforeEach(async () => {
  jar.clear();
  w = await makeWorld();
});
afterAll(() => db.$disconnect());

async function signIn(u: World["users"][keyof World["users"]]) {
  jar.set(SESSION_COOKIE, await signSession({ uid: u.id, role: u.role, name: u.name }));
}
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
/** next/navigation's redirect() throws; its digest holds the target. */
const redirectsTo = async (p: Promise<unknown>, path: string) =>
  expect(p).rejects.toMatchObject({ digest: expect.stringContaining(`;${path};`) });

describe("signing in and out", () => {
  it("right password: sets a session for that user", async () => {
    await redirectsTo(login(null, form({ username: " Cashier1 ", password: PASSWORD })), "/");
    expect(await verifySession(jar.get(SESSION_COOKIE))).toMatchObject({ uid: w.users.cashier1.id, role: "CASHIER" });
  });

  it("wrong password, unknown user or a switched-off user: refused, no session", async () => {
    expect(await login(null, form({ username: "cashier1", password: "wrong" }))).toEqual({ error: "badLogin" });
    expect(await login(null, form({ username: "nobody", password: PASSWORD }))).toEqual({ error: "badLogin" });
    expect(await login(null, form({ username: "retired", password: PASSWORD }))).toEqual({ error: "badLogin" });
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("signing out removes the session", async () => {
    await signIn(w.users.cashier1);
    await redirectsTo(logout(), "/login");
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("a session of a user who was switched off afterwards no longer works", async () => {
    await signIn(w.users.cashier1);
    await db.user.update({ where: { id: w.users.cashier1.id }, data: { active: false } });
    await redirectsTo(transitionAction(null, form({ id: "1", to: "PAID" })), "/login");
  });
});

describe("actions check the role before doing anything", () => {
  it("signed out: sent to sign-in", async () => {
    await redirectsTo(transitionAction(null, form({ id: "1", to: "PAID" })), "/login");
    await redirectsTo(createReceiptAction({}), "/login");
  });

  it("wrong role: sent home, nothing created", async () => {
    await signIn(w.users.cashier1);
    await redirectsTo(createReceiptAction({ storeId: w.S1.id, items: [{ productId: w.P1.id, qty: 1 }] }), "/");
    await signIn(w.users.loading);
    await redirectsTo(createReturnAction({ receiptId: 1, reason: "x", items: [] }), "/");
    await signIn(w.users.assistant);
    await redirectsTo(correctReceiptAction(1, {}, "x"), "/");
    expect(await db.receipt.count()).toBe(0);
  });
});

describe("issuing through the action", () => {
  it("creates the order and reports the receipt numbers", async () => {
    await signIn(w.users.assistant);
    const res = await createReceiptAction({ storeId: w.S1.id, items: [{ productId: w.P1.id, qty: 12 }] });
    expect(res.ok).toBe(true);
    expect(res.receipts).toHaveLength(2);
  });

  it("rejects bad input before touching the database", async () => {
    await signIn(w.users.assistant);
    for (const bad of [
      null,
      { storeId: w.S1.id, items: [] },
      { storeId: w.S1.id, items: [{ productId: w.P1.id, qty: 0 }] },
      { storeId: w.S1.id, items: [{ productId: w.P1.id, qty: 1.5 }] },
      { storeId: w.S1.id, buyerName: "x".repeat(121), items: [{ productId: w.P1.id, qty: 1 }] },
    ]) {
      expect(await createReceiptAction(bad)).toEqual({ error: "invalid" });
    }
    expect(await db.receipt.count()).toBe(0);
  });

  it("turns a business-rule refusal into a message key", async () => {
    await signIn(w.users.assistant);
    expect(await createReceiptAction({ storeId: w.S1.id, items: [{ productId: w.P1.id, qty: 99 }] })).toMatchObject({
      error: "notEnoughStock",
      detail: { code: "CH-1", available: 14, requested: 99 },
    });
  });
});

describe("steps and mismatch counts through the action", () => {
  it("saves the loading counts sent by the mismatch window", async () => {
    const r = await receiptAt(w, "AT_LOADING");
    await signIn(w.users.loading);
    const res = await transitionAction(null, form({ id: String(r.id), to: "MISMATCH", note: "ناقص", counts: JSON.stringify({ [w.P1.id]: 3, [w.P2.id]: 2 }) }));
    expect(res).toEqual({ ok: true });
    const ev = await db.receiptEvent.findFirstOrThrow({ where: { receiptId: r.id, toStatus: "MISMATCH" } });
    expect(ev.counts).toEqual({ [w.P1.id]: 3, [w.P2.id]: 2 });
  });

  it("rejects broken or impossible counts", async () => {
    const r = await receiptAt(w, "AT_LOADING");
    await signIn(w.users.loading);
    for (const counts of ["{not json", "[1,2]", JSON.stringify({ abc: 1 }), JSON.stringify({ [w.P1.id]: -2 }), JSON.stringify({ [w.P1.id]: "3" })]) {
      expect(await transitionAction(null, form({ id: String(r.id), to: "MISMATCH", note: "x", counts }))).toEqual({ error: "invalid" });
    }
    expect((await db.receipt.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("AT_LOADING");
  });

  it("a made-up status is refused", async () => {
    const r = await receiptAt(w, "PENDING_PAYMENT");
    await signIn(w.users.cashier1);
    expect(await transitionAction(null, form({ id: String(r.id), to: "LOADED" }))).toEqual({ error: "notAllowed" });
    expect(await transitionAction(null, form({ id: String(r.id), to: "WHATEVER" }))).toEqual({ error: "notAllowed" });
  });
});

describe("correction and returns through the actions", () => {
  it("issues the corrected receipt", async () => {
    const old = await receiptAt(w, "MISMATCH");
    await signIn(w.users.cashier1);
    const res = await correctReceiptAction(
      old.id,
      { storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 3 }, { productId: w.P2.id, qty: 2 }] },
      "ناقص كرسي",
    );
    expect(res.ok).toBe(true);
    expect((await db.receipt.findUniqueOrThrow({ where: { id: res.id! } })).replacesId).toBe(old.id);
  });

  it("records عجز sent with the corrected receipt, and rejects broken عجز input", async () => {
    const old = await receiptAt(w, "MISMATCH");
    await signIn(w.users.cashier1);
    const items = { storeId: w.S1.id, sourceLocationId: w.G1.id, items: [{ productId: w.P1.id, qty: 3 }, { productId: w.P2.id, qty: 2 }] };
    for (const bad of [null, "x", [{ productId: w.P1.id, qty: 0 }], [{ productId: w.P1.id, qty: 1.5 }], [{ productId: "1", qty: 1 }]]) {
      expect(await correctReceiptAction(old.id, items, "ناقص", bad)).toEqual({ error: "invalid" });
    }
    expect(await correctReceiptAction(old.id, items, "ناقص", [{ productId: w.P1.id, qty: 1 }])).toMatchObject({ ok: true });
    expect(await db.stockMovement.count({ where: { type: "SHORTAGE" } })).toBe(1);
  });

  it("records a return and gives back its number", async () => {
    const r = await receiptAt(w, "LOADED");
    await signIn(w.users.cashier1);
    const res = await createReturnAction({ receiptId: r.id, reason: "مكسور", items: [{ productId: w.P1.id, intact: 0, damaged: 1 }] });
    expect(res).toMatchObject({ ok: true, number: 1 });
    expect(await createReturnAction({ receiptId: r.id, reason: "x", items: [{ productId: w.P1.id, intact: -1, damaged: 0 }] })).toEqual({ error: "invalid" });
  });
});
