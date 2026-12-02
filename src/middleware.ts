import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/**
 * The sign-in page at the address the browser actually used.
 * Behind the HTTPS front (Caddy, or scripts/https-proxy.mjs) req.nextUrl carries the app's
 * internal address (e.g. localhost:3001), which phones can't reach; the Host header and
 * x-forwarded-proto carry the real one. Middleware needs an absolute URL here.
 */
function loginUrl(req: NextRequest) {
  const host = req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") === "https" ? "https" : req.nextUrl.protocol.replace(":", "");
  if (host && /^[A-Za-z0-9.\-]+(:\d{1,5})?$/.test(host)) return new URL("/login", `${proto}://${host}`);
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return url;
}

export async function middleware(req: NextRequest) {
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return NextResponse.redirect(loginUrl(req));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|manifest.webmanifest|app-icon|apple-icon).*)"],
};
