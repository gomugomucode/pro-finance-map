import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { shareToken } from "@/lib/statement-share";
import { z } from "zod";

const scope = z.object({ business_id: z.string().uuid(), party_id: z.string().uuid() });
type ShareRow = { id: string; created_at: string; expires_at: string };
type Rpc = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
function args(data: z.infer<typeof scope>) {
  return { _business_id: data.business_id, _party_id: data.party_id };
}
export const createStatementShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    scope.extend({ hash: shareToken, days: z.union([z.literal(1), z.literal(3), z.literal(7)]) }),
  )
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as unknown as Rpc).rpc(
      "create_party_statement_share",
      {
        ...args(data),
        _token_hash: data.hash,
        _days: data.days,
      },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const listStatementShares = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(scope)
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as unknown as Rpc).rpc(
      "list_party_statement_shares",
      args(data),
    );
    if (result.error) throw new Error(result.error.message);
    return result.data as ShareRow[];
  });
export const revokeStatementShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(scope.extend({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as unknown as Rpc).rpc(
      "revoke_party_statement_share",
      { ...args(data), _id: data.id },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
