import type { Role } from "@prisma/client";

export type NavItem = { href: string; key: string; roles: Role[] };

/** Navigation, grouped the way the work moves through the business. */
export const NAV: NavItem[] = [
  { href: "/receipts/new", key: "newReceipt", roles: ["ASSISTANT", "MANAGER"] },
  { href: "/queue/cashier", key: "cashier", roles: ["CASHIER", "MANAGER"] },
  { href: "/queue/warehouse", key: "warehouse", roles: ["WAREHOUSE", "MANAGER"] },
  { href: "/queue/loading", key: "loading", roles: ["LOADING", "MANAGER"] },
  { href: "/receipts", key: "receipts", roles: ["CASHIER", "MANAGER"] },
  { href: "/receipts/daily", key: "daily", roles: ["CASHIER", "MANAGER"] },
  { href: "/stock", key: "stock", roles: ["MANAGER"] },
  { href: "/shortages", key: "shortages", roles: ["MANAGER"] },
  { href: "/products", key: "products", roles: ["MANAGER"] },
  { href: "/settings/locations", key: "locations", roles: ["ADMIN"] },
  { href: "/settings/users", key: "users", roles: ["ADMIN"] },
];

export function navFor(role: Role) {
  return NAV.filter((n) => role === "ADMIN" || n.roles.includes(role));
}

/** Where each role lands after login. */
export function homeFor(role: Role) {
  return navFor(role)[0]?.href ?? "/receipts";
}
