import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { invalidateBusinessRecords } from "../business-query-cache";

describe("business mutation cache consistency", () => {
  it("invalidates all current-business projections, not other tenants or personal queries", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const keys = [
      "business_dashboard",
      "business_reports",
      "business_products",
      "business_accounts",
      "business_parties",
      "party_ledger",
      "pos_catalog",
    ];
    for (const key of keys) {
      client.setQueryData([key, "business-a"], { amount: 1 });
      client.setQueryData([key, "business-b"], { amount: 2 });
    }
    client.setQueryData(["profile"], { name: "test" });
    await invalidateBusinessRecords(client, "business-a");
    for (const key of keys) {
      expect(client.getQueryState([key, "business-a"])?.isInvalidated).toBe(true);
      expect(client.getQueryState([key, "business-b"])?.isInvalidated).toBe(false);
    }
    expect(client.getQueryState(["profile"])?.isInvalidated).toBe(false);
    client.clear();
  });
});
