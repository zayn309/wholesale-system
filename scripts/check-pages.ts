// Fetches every page as each role and reports status + any error markers.
import { PrismaClient } from "@prisma/client";
import { signSession } from "../src/lib/session";

const db = new PrismaClient();
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

async function get(path: string, cookie?: string) {
  const res = await fetch(BASE + path, {
    redirect: "manual",
    headers: cookie ? { cookie: `session=${cookie}` } : {},
  });
  const body = res.status === 200 ? await res.text() : "";
  const err = /Unhandled Runtime Error|Application error|MISSING_MESSAGE|IntlError/.test(body);
  return { status: res.status, loc: res.headers.get("location"), err, body };
}

async function main() {
  const r0 = await get("/login");
  console.log("login (anon)", r0.status, r0.err ? "ERROR" : "", r0.body.includes('dir="rtl"') ? "rtl" : "NOT-RTL");
  const r1 = await get("/stock");
  console.log("stock (anon) ->", r1.status, r1.loc);

  const receipts = await db.receipt.findMany({ orderBy: { id: "asc" } });
  const voided = receipts.find((r) => r.status === "VOIDED")!;
  const corrected = receipts.find((r) => r.replacesId)!;
  const pages = [
    "/", "/receipts/new", "/receipts", "/receipts?status=LOADED", "/receipts?q=1",
    "/queue/cashier", "/queue/warehouse", "/queue/loading",
    `/receipts/${voided.id}`, `/receipts/${corrected.id}`, `/print/receipt/${corrected.id}`,
    "/products", "/stock", "/settings/locations", "/settings/users",
  ];
  for (const username of ["admin", "sales1", "cashier1", "loading1"]) {
    const u = await db.user.findUniqueOrThrow({ where: { username } });
    const token = await signSession({ uid: u.id, role: u.role, name: u.name });
    const out: string[] = [];
    for (const p of pages) {
      const r = await get(p, token);
      out.push(`${p}=${r.status}${r.loc ? "→" + r.loc.replace(BASE, "") : ""}${r.err ? "!ERR" : ""}`);
    }
    console.log(`\n[${username}]\n  ` + out.join("\n  "));
  }
}
main().finally(() => db.$disconnect());
