import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { middleware } from "@/middleware";
import { SESSION_COOKIE, signSession, verifySession } from "@/lib/session";

const someone = { uid: 7, role: "CASHIER" as const, name: "أحمد" };

describe("sessions", () => {
  afterEach(() => vi.useRealTimers());

  it("a signed session reads back the same", async () => {
    expect(await verifySession(await signSession(someone))).toEqual(someone);
  });

  it("no token, junk, or a changed token is refused", async () => {
    const token = await signSession(someone);
    const [h, , s] = token.split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...someone, role: "ADMIN" })).toString("base64url")}.${s}`;
    expect(await verifySession(undefined)).toBeNull();
    expect(await verifySession("not-a-token")).toBeNull();
    expect(await verifySession(forged)).toBeNull();
  });

  it("a token signed with another secret is refused", async () => {
    const other = await new SignJWT(someone)
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("another-secret-another-secret-another"));
    expect(await verifySession(other)).toBeNull();
  });

  it("a session ends after 12 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T06:00:00Z"));
    const token = await signSession(someone);
    vi.setSystemTime(new Date("2026-12-01T17:59:00Z"));
    expect(await verifySession(token)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-01T18:01:00Z"));
    expect(await verifySession(token)).toBeNull();
  });

  it("won't sign anything without a long enough secret", async () => {
    const saved = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "short";
    await expect(signSession(someone)).rejects.toThrow(/SESSION_SECRET/);
    process.env.SESSION_SECRET = saved;
  });
});

describe("sign-in redirect (middleware)", () => {
  /** A request as the app sees it behind the HTTPS front: internal URL, real Host header. */
  const req = (path: string, headers: Record<string, string> = {}, cookie?: string) =>
    new NextRequest(`http://localhost:3001${path}`, {
      headers: { ...headers, ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}) },
    });

  it("sends a signed-out phone to the address it used, not localhost:3001", async () => {
    const res = await middleware(req("/receipts/12", { host: "192.168.100.10:3000", "x-forwarded-proto": "https" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://192.168.100.10:3000/login");
  });

  it("keeps plain http when the request wasn't forwarded over HTTPS", async () => {
    const res = await middleware(req("/", { host: "shop.local" }));
    expect(res.headers.get("location")).toBe("http://shop.local/login");
  });

  it("ignores a forged Host header and falls back to the app's own address", async () => {
    const res = await middleware(req("/receipts?x=1", { host: "evil.com/phish?" }));
    expect(res.headers.get("location")).toBe("http://localhost:3001/login");
  });

  it("lets a signed-in user through", async () => {
    const res = await middleware(req("/receipts", { host: "192.168.100.10:3000" }, await signSession(someone)));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("redirects a bad session cookie to sign-in", async () => {
    const res = await middleware(req("/receipts", { host: "192.168.100.10:3000" }, "garbage"));
    expect(res.status).toBe(307);
  });
});
