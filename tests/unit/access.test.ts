import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { hasRole, PRINT_ROLES, RECEIPT_VIEWERS } from "@/lib/auth";
import { homeFor, navFor } from "@/lib/nav";
import { allowedTransitions, TRANSITIONS } from "@/lib/receipts";
import { canReturn } from "@/lib/returns";
import { canSeeReceipt, canUseStore, receiptScopeFor } from "@/lib/store-access";

const ROLES: Role[] = ["ADMIN", "MANAGER", "ASSISTANT", "CASHIER", "WAREHOUSE", "LOADING"];
const steps = (status: Parameters<typeof allowedTransitions>[0], role: Role) =>
  allowedTransitions(status, role).map((t) => t.to).sort();

describe("receipt status: who may move it where", () => {
  it("cashier pays or cancels a new receipt", () => {
    expect(steps("PENDING_PAYMENT", "CASHIER")).toEqual(["CANCELLED", "PAID"]);
  });

  it("garage staff collect and send to loading; loading loads or reports a mismatch", () => {
    expect(steps("PAID", "WAREHOUSE")).toEqual(["COLLECTING"]);
    expect(steps("COLLECTING", "WAREHOUSE")).toEqual(["AT_LOADING"]);
    expect(steps("AT_LOADING", "LOADING")).toEqual(["LOADED", "MISMATCH"]);
  });

  it("only a manager (or admin) sends a mismatch back to loading", () => {
    expect(steps("MISMATCH", "MANAGER")).toEqual(["AT_LOADING"]);
    for (const r of ["CASHIER", "WAREHOUSE", "LOADING", "ASSISTANT"] as Role[]) expect(steps("MISMATCH", r)).toEqual([]);
  });

  it("nobody skips a step or moves a finished receipt", () => {
    for (const role of ROLES) {
      for (const done of ["LOADED", "CANCELLED", "VOIDED"] as const) expect(steps(done, role)).toEqual([]);
      expect(steps("PAID", role)).not.toContain("LOADED");
      expect(steps("PENDING_PAYMENT", role)).not.toContain("COLLECTING");
    }
  });

  it("cancelling is only possible before payment", () => {
    for (const [from, list] of Object.entries(TRANSITIONS)) {
      if (from !== "PENDING_PAYMENT") expect(list.map((t) => t.to)).not.toContain("CANCELLED");
    }
  });

  it("the sales assistant moves nothing", () => {
    for (const status of Object.keys(TRANSITIONS)) expect(steps(status as never, "ASSISTANT")).toEqual([]);
  });

  it("cancel, mismatch and sending back all need a written reason", () => {
    const needs = Object.entries(TRANSITIONS).flatMap(([from, l]) => l.filter((t) => t.needsNote).map((t) => `${from}>${t.to}`));
    expect(needs.sort()).toEqual(["AT_LOADING>MISMATCH", "MISMATCH>AT_LOADING", "PENDING_PAYMENT>CANCELLED"]);
  });

  it("the admin may do every step", () => {
    for (const [from, list] of Object.entries(TRANSITIONS)) {
      expect(steps(from as never, "ADMIN")).toEqual(list.map((t) => t.to).sort());
    }
  });
});

describe("own store / own garage", () => {
  const r = { storeId: 1, sourceLocationId: 10 };

  it("a cashier sees only their store's receipts", () => {
    expect(canSeeReceipt({ role: "CASHIER", locationId: 1 }, r)).toBe(true);
    expect(canSeeReceipt({ role: "CASHIER", locationId: 2 }, r)).toBe(false);
    expect(canSeeReceipt({ role: "CASHIER", locationId: null }, r)).toBe(false);
    expect(receiptScopeFor({ role: "CASHIER", locationId: 1 })).toEqual({ storeId: 1 });
    expect(receiptScopeFor({ role: "CASHIER", locationId: null })).toEqual({ storeId: -1 });
  });

  it("garage staff see only their garage's receipts", () => {
    expect(canSeeReceipt({ role: "WAREHOUSE", locationId: 10 }, r)).toBe(true);
    expect(canSeeReceipt({ role: "WAREHOUSE", locationId: 11 }, r)).toBe(false);
    expect(receiptScopeFor({ role: "WAREHOUSE", locationId: 10 })).toEqual({ sourceLocationId: 10 });
    expect(receiptScopeFor({ role: "WAREHOUSE" })).toEqual({ sourceLocationId: -1 });
  });

  it("manager, admin and loading see everything (one loading area for all garages)", () => {
    for (const role of ["MANAGER", "ADMIN", "LOADING"] as Role[]) {
      expect(canSeeReceipt({ role, locationId: 99 }, r)).toBe(true);
      expect(receiptScopeFor({ role })).toEqual({});
    }
  });

  it("only a cashier is tied to one store when issuing", () => {
    expect(canUseStore({ role: "CASHIER", locationId: 1 }, 1)).toBe(true);
    expect(canUseStore({ role: "CASHIER", locationId: 1 }, 2)).toBe(false);
    expect(canUseStore({ role: "MANAGER" }, 2)).toBe(true);
  });
});

describe("menus and permissions", () => {
  it("each role lands on its own work", () => {
    expect(homeFor("ASSISTANT")).toBe("/receipts/new");
    expect(homeFor("CASHIER")).toBe("/queue/cashier");
    expect(homeFor("WAREHOUSE")).toBe("/queue/warehouse");
    expect(homeFor("LOADING")).toBe("/queue/loading");
  });

  it("settings are for the admin only; the admin sees every menu", () => {
    for (const role of ROLES.filter((r) => r !== "ADMIN")) {
      expect(navFor(role).map((n) => n.href)).not.toContain("/settings/users");
    }
    expect(navFor("ADMIN").length).toBe(11);
  });

  it("the shortage (عجز) list is for the manager", () => {
    const who = ROLES.filter((r) => r !== "ADMIN" && navFor(r).some((n) => n.href === "/shortages"));
    expect(who).toEqual(["MANAGER"]);
  });

  it("the daily summary is for the cashier and manager", () => {
    const who = ROLES.filter((r) => r !== "ADMIN" && navFor(r).some((n) => n.href === "/receipts/daily"));
    expect(who.sort()).toEqual(["CASHIER", "MANAGER"]);
  });

  it("only the cashier prints; the assistant can't open receipts", () => {
    expect(PRINT_ROLES).toEqual(["CASHIER"]);
    expect(RECEIPT_VIEWERS).not.toContain("ASSISTANT");
    expect(hasRole({ role: "ADMIN" }, PRINT_ROLES)).toBe(true);
    expect(hasRole({ role: "MANAGER" }, PRINT_ROLES)).toBe(false);
  });

  it("returns are taken by the cashier, manager or admin", () => {
    expect(ROLES.filter((role) => canReturn({ role })).sort()).toEqual(["ADMIN", "CASHIER", "MANAGER"]);
  });
});
