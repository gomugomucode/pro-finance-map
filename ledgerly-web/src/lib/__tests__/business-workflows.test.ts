import { describe, expect, it } from "vitest";
import {
  availableBusinessWorkflows,
  canOpenBusinessRoute,
  validateCreateSearch,
} from "../business-workflows";
import { hasPermission, ROLE_PERMISSION_PRESETS } from "../business-permissions";

describe("business workflow navigation", () => {
  const can = (role: string) => (permission: Parameters<typeof hasPermission>[1]) =>
    hasPermission(ROLE_PERMISSION_PRESETS[role], permission);

  it("offers all five owner workflows only when a workspace is ready", () => {
    expect(availableBusinessWorkflows(can("owner"), true)).toHaveLength(5);
    expect(availableBusinessWorkflows(can("owner"), false)).toEqual([]);
  });
  it("requires both read and write access to open creation forms", () => {
    expect(availableBusinessWorkflows(can("cashier"), true).map((action) => action.to)).toEqual([
      "/sales",
      "/parties",
    ]);
    expect(availableBusinessWorkflows(can("accountant"), true).map((action) => action.to)).toEqual([
      "/expenses",
    ]);
  });
  it("keeps Neon-only sessions away from Supabase business modules", () => {
    expect(canOpenBusinessRoute("/sales", can("owner"), false, true)).toBe(false);
    expect(canOpenBusinessRoute("/business", can("owner"), false, true)).toBe(true);
    expect(canOpenBusinessRoute("/neon-hub", can("owner"), true, true)).toBe(false);
  });
  it("does not expose restricted navigation and supports onboarding", () => {
    expect(canOpenBusinessRoute("/staff", can("cashier"), true, true)).toBe(false);
    expect(canOpenBusinessRoute("/sales", can("owner"), true, false)).toBe(false);
    expect(canOpenBusinessRoute("/business", () => false, true, false)).toBe(true);
  });
  it("only recognizes an explicit create intent", () => {
    expect(validateCreateSearch({ create: true })).toEqual({ create: true });
    expect(validateCreateSearch({ create: "true" })).toEqual({ create: true });
    expect(validateCreateSearch({ create: false })).toEqual({});
    expect(validateCreateSearch({ create: "anything" })).toEqual({});
  });
});
