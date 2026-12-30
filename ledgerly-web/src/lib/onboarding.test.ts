import { describe, expect, it, vi } from "vitest";
import { completeWorkspace, initialAccount } from "./onboarding";
import { accountInput } from "./schemas";

const input = {
  workspaceType: "personal" as const,
  baseCurrency: "NPR",
  country: "Nepal",
  accountName: "Main Account",
  startingBalance: "0",
};

describe("workspace onboarding", () => {
  it("matches the backend account schema and starts without invented money", () => {
    const account = initialAccount(input);
    expect(accountInput.safeParse(account).success).toBe(true);
    expect(account).toMatchObject({
      type: "bank",
      opening_balance_minor: 0,
      current_balance_minor: 0,
    });
  });

  it("never creates personal accounts for a business workspace", async () => {
    const actions = { listAccounts: vi.fn(), createAccount: vi.fn(), saveProfile: vi.fn() };
    await completeWorkspace({ ...input, workspaceType: "business" }, actions);
    expect(actions.listAccounts).not.toHaveBeenCalled();
    expect(actions.createAccount).not.toHaveBeenCalled();
    expect(actions.saveProfile).toHaveBeenCalledWith({
      workspaceType: "business",
      baseCurrency: "NPR",
      country: "Nepal",
      onboardingCompleted: true,
    });
  });

  it("does not complete the profile if account creation fails", async () => {
    const actions = {
      listAccounts: vi.fn().mockResolvedValue([]),
      createAccount: vi.fn().mockRejectedValue(new Error("network")),
      saveProfile: vi.fn(),
    };
    await expect(completeWorkspace(input, actions)).rejects.toThrow("network");
    expect(actions.saveProfile).not.toHaveBeenCalled();
  });

  it("does not duplicate an existing account when setup is retried", async () => {
    const actions = {
      listAccounts: vi.fn().mockResolvedValue([{ id: "existing" }]),
      createAccount: vi.fn(),
      saveProfile: vi.fn(),
    };
    await completeWorkspace(input, actions);
    expect(actions.createAccount).not.toHaveBeenCalled();
    expect(actions.saveProfile).toHaveBeenCalled();
  });

  it("rejects invalid opening balances rather than silently recording zero", () => {
    for (const startingBalance of ["abc", "1.234", "Infinity", "999999999999999999999"]) {
      expect(() => initialAccount({ ...input, startingBalance })).toThrow();
    }
  });
});
