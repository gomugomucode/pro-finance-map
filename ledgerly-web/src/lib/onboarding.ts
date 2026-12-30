import { accountInput, type AccountInput } from "./schemas";
import type { WorkspaceType } from "./modules";
import { toMinor } from "./money";

type Preferences = {
  workspaceType: WorkspaceType;
  baseCurrency: string;
  country: string;
};

type SetupInput = Preferences & { accountName: string; startingBalance: string };

type SetupActions = {
  listAccounts: () => Promise<readonly unknown[]>;
  createAccount: (account: AccountInput) => Promise<unknown>;
  saveProfile: (preferences: Preferences & { onboardingCompleted: true }) => Promise<unknown>;
};

export function initialAccount(input: SetupInput): AccountInput | null {
  if (input.workspaceType === "business" || !input.accountName.trim()) return null;
  const value = input.startingBalance.trim();
  if (value && !/^-?\d+(\.\d{1,2})?$/.test(value)) {
    throw new Error("Enter a valid opening balance with at most two decimal places.");
  }
  const balance = toMinor(value ? Number(value) : 0);
  if (!Number.isSafeInteger(balance) || (value && !Number.isFinite(Number(value)))) {
    throw new Error("Enter a smaller opening balance.");
  }
  const account = accountInput.safeParse({
    name: input.accountName,
    type: "bank",
    currency: input.baseCurrency,
    opening_balance_minor: balance,
    current_balance_minor: balance,
    color: "#2563EB",
  });
  if (!account.success) throw new Error("Check the account name and currency.");
  return account.data;
}

export async function completeWorkspace(input: SetupInput, actions: SetupActions) {
  const { workspaceType, baseCurrency, country } = input;
  const account = initialAccount(input);
  // On a retry, preserve existing accounts. Business accounts belong to a business,
  // and are provisioned by the business creation RPC instead.
  if (account && (await actions.listAccounts()).length === 0) {
    await actions.createAccount(account);
  }
  await actions.saveProfile({ workspaceType, baseCurrency, country, onboardingCompleted: true });
}
