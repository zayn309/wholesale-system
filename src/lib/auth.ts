import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";

export async function currentUser() {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.uid },
    select: { id: true, name: true, username: true, role: true, active: true, locationId: true },
  });
  return user?.active ? user : null;
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** Use at the top of pages and server actions. Redirects if not allowed. */
/** Roles that may open receipts other than by creating one. The sales assistant only creates them. */
export const RECEIPT_VIEWERS: Role[] = ["MANAGER", "CASHIER", "WAREHOUSE", "LOADING"];

/** Only the cashier prints receipts (2026-12-01). The admin passes every check anyway. */
export const PRINT_ROLES: Role[] = ["CASHIER"];

export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role) && user.role !== "ADMIN") redirect("/");
  return user;
}

export function hasRole(user: { role: Role }, roles: Role[]) {
  return user.role === "ADMIN" || roles.includes(user.role);
}
