import type { QueryClient } from "@tanstack/react-query";

/** Every posted business mutation can change derived balances, reports and catalog data.
 * Refresh this business only; never invalidate data belonging to another workspace. */
export function invalidateBusinessRecords(client: QueryClient, businessId: string) {
  return client.invalidateQueries({ predicate: ({ queryKey }) => queryKey.includes(businessId) });
}
