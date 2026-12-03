"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type ReceiptStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";
import { correctReceipt, createOrder, DomainError, transitionReceipt } from "@/lib/receipts";
import { moveGarage } from "@/lib/garages";
import { createReturn } from "@/lib/returns";

export type ActionState = { error?: string; detail?: Record<string, string | number>; ok?: boolean } | null;

function fail(e: unknown): { error: string; detail?: Record<string, string | number> } {
  if (e instanceof DomainError) return { error: e.code, detail: e.detail };
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
  console.error(e);
  return { error: "generic" };
}

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

// ---------- session ----------

export async function login(_: ActionState, form: FormData): Promise<ActionState> {
  const username = str(form.get("username")).toLowerCase();
  const password = str(form.get("password"));
  const user = await db.user.findUnique({ where: { username } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return { error: "badLogin" };
  }
  const token = await signSession({ uid: user.id, role: user.role, name: user.name });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

// ---------- receipts ----------

const receiptSchema = z.object({
  storeId: z.coerce.number().int().positive(),
  sourceLocationId: z.coerce.number().int().positive(),
  buyerName: z.string().max(120).optional(),
  buyerPhone: z.string().max(40).optional(),
  note: z.string().max(500).optional(),
  items: z
    .array(z.object({ productId: z.number().int().positive(), qty: z.number().int().positive().max(1_000_000) }))
    .min(1),
});

/** The assistant's order: the system picks the garages and may create several receipts. */
export async function createReceiptAction(
  input: unknown,
): Promise<ActionState & { receipts?: { id: number; number: number }[] }> {
  const user = await requireUser(["ASSISTANT", "MANAGER"]);
  const parsed = receiptSchema.omit({ sourceLocationId: true }).safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  try {
    const receipts = await createOrder(parsed.data, user.id);
    revalidatePath("/queue/cashier");
    return { ok: true, receipts: receipts.map((r) => ({ id: r.id, number: r.number })) };
  } catch (e) {
    return fail(e);
  }
}

/** Admin: move a garage closer to or farther from a store in its garage order. */
export async function moveGarageAction(form: FormData) {
  await requireUser(["ADMIN"]);
  const storeId = Number(form.get("storeId"));
  const garageId = Number(form.get("garageId"));
  const direction = form.get("direction") === "up" ? -1 : 1;
  if (!storeId || !garageId) return;
  await moveGarage(storeId, garageId, direction);
  revalidatePath("/settings/locations");
}

/** عجز recorded with a corrected receipt: pieces the garage doesn't have. */
const shortageSchema = z
  .array(z.object({ productId: z.number().int().positive(), qty: z.number().int().positive().max(1_000_000) }))
  .max(500);

export async function correctReceiptAction(
  oldId: number,
  input: unknown,
  reason: string,
  shortages: unknown = [],
): Promise<ActionState & { id?: number }> {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const parsed = receiptSchema.safeParse(input);
  const missing = shortageSchema.safeParse(shortages);
  if (!parsed.success || !missing.success) return { error: "invalid" };
  try {
    const receipt = await correctReceipt(oldId, parsed.data, user, String(reason ?? ""), missing.data);
    revalidatePath("/queue", "layout");
    revalidatePath(`/receipts/${oldId}`);
    revalidatePath("/shortages");
    revalidatePath("/stock");
    return { ok: true, id: receipt.id };
  } catch (e) {
    return fail(e);
  }
}

export async function transitionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = Number(form.get("id"));
  const to = str(form.get("to")) as ReceiptStatus;
  const note = str(form.get("note")) || undefined;
  let counts: Record<number, number> | undefined;
  const rawCounts = str(form.get("counts"));
  if (rawCounts) {
    const parsed = z.record(z.string().regex(/^\d+$/), z.number().int().min(0).max(1_000_000)).safeParse(
      (() => {
        try {
          return JSON.parse(rawCounts);
        } catch {
          return null;
        }
      })(),
    );
    if (!parsed.success) return { error: "invalid" };
    counts = Object.fromEntries(Object.entries(parsed.data).map(([k, v]) => [Number(k), v]));
  }
  try {
    await transitionReceipt(id, to, user, note, counts);
  } catch (e) {
    return fail(e);
  }
  revalidatePath(`/receipts/${id}`);
  revalidatePath("/queue", "layout");
  return { ok: true };
}

// ---------- buyer returns ----------

const qtyField = z.coerce.number().int().min(0).max(1_000_000);
const returnSchema = z.object({
  receiptId: z.coerce.number().int().positive(),
  reason: z.string().max(500),
  items: z
    .array(z.object({ productId: z.coerce.number().int().positive(), intact: qtyField, damaged: qtyField }))
    .max(500),
});

export async function createReturnAction(input: unknown): Promise<ActionState & { number?: number }> {
  const user = await requireUser(["CASHIER", "MANAGER"]);
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  try {
    const ret = await createReturn(parsed.data, user);
    revalidatePath(`/receipts/${parsed.data.receiptId}`);
    revalidatePath("/receipts/daily");
    revalidatePath("/stock");
    return { ok: true, number: ret.number };
  } catch (e) {
    return fail(e);
  }
}

// ---------- products & stock ----------

const productSchema = z.object({
  code: z.string().min(1).max(40),
  name: z.string().min(1).max(200),
  factory: z.string().min(1).max(120),
  unit: z.string().min(1).max(30),
  price: z.coerce.number().nonnegative().max(1e9),
});

export async function saveProduct(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(["MANAGER"]);
  const id = Number(form.get("id")) || null;
  const parsed = productSchema.safeParse({
    code: str(form.get("code")),
    name: str(form.get("name")),
    factory: str(form.get("factory")).replace(/\s+/g, " "),
    unit: str(form.get("unit")),
    price: str(form.get("price")),
  });
  if (!parsed.success) return { error: "invalid" };
  const { factory: factoryName, ...rest } = parsed.data;
  try {
    // A new factory name creates the factory; an existing one is reused.
    const factory = await db.factory.upsert({ where: { name: factoryName }, update: {}, create: { name: factoryName } });
    const data = { ...rest, factoryId: factory.id, price: new Prisma.Decimal(rest.price.toFixed(2)) };
    if (id) await db.product.update({ where: { id }, data });
    else await db.product.create({ data });
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/products");
  return { ok: true };
}

const stockSchema = z.object({
  productId: z.coerce.number().int().positive(),
  locationId: z.coerce.number().int().positive(),
  qty: z.coerce.number().int().refine((n) => n !== 0),
  type: z.enum(["STOCK_IN", "ADJUSTMENT"]),
  note: z.string().max(300).optional(),
});

export async function addStockMovement(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser(["MANAGER"]);
  const parsed = stockSchema.safeParse({
    productId: form.get("productId"),
    locationId: form.get("locationId"),
    qty: form.get("qty"),
    type: form.get("type"),
    note: str(form.get("note")) || undefined,
  });
  if (!parsed.success) return { error: "invalid" };
  if (parsed.data.type === "STOCK_IN" && parsed.data.qty < 0) return { error: "invalid" };
  if (parsed.data.type === "ADJUSTMENT" && !parsed.data.note) return { error: "noteRequired" };
  await db.stockMovement.create({ data: { ...parsed.data, userId: user.id } });
  revalidatePath("/stock");
  revalidatePath("/products");
  return { ok: true };
}

// ---------- locations & users ----------

export async function saveLocation(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(["ADMIN"]);
  const name = str(form.get("name"));
  const type = str(form.get("type"));
  if (!name || (type !== "STORE" && type !== "GARAGE")) return { error: "invalid" };
  await db.location.create({ data: { name, type } });
  revalidatePath("/settings/locations");
  return { ok: true };
}

const userSchema = z.object({
  username: z.string().regex(/^[a-z0-9._-]{3,30}$/),
  name: z.string().min(1).max(100),
  role: z.enum(["ADMIN", "MANAGER", "ASSISTANT", "CASHIER", "WAREHOUSE", "LOADING"]),
  locationId: z.coerce.number().int().positive().optional(),
  password: z.string().min(6).max(100),
});

export async function createUser(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(["ADMIN"]);
  const parsed = userSchema.safeParse({
    username: str(form.get("username")).toLowerCase(),
    name: str(form.get("name")),
    role: form.get("role"),
    locationId: str(form.get("locationId")) || undefined,
    password: str(form.get("password")),
  });
  if (!parsed.success) return { error: "invalidUser" };
  const { password, ...rest } = parsed.data;
  try {
    await db.user.create({ data: { ...rest, passwordHash: await bcrypt.hash(password, 10) } });
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/settings/users");
  return { ok: true };
}

export async function toggleUserActive(form: FormData) {
  const admin = await requireUser(["ADMIN"]);
  const id = Number(form.get("id"));
  if (id === admin.id) return; // don't lock yourself out
  const u = await db.user.findUnique({ where: { id } });
  if (u) await db.user.update({ where: { id }, data: { active: !u.active } });
  revalidatePath("/settings/users");
}

export async function resetPassword(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser(["ADMIN"]);
  const id = Number(form.get("id"));
  const password = str(form.get("password"));
  if (password.length < 6) return { error: "invalidUser" };
  await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10) } });
  return { ok: true };
}
