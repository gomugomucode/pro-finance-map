import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agingSnapshot } from "@/lib/outstanding-aging";
import { z } from "zod";

export const getOutstandingAging = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ business_id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    type Rpc = {
      rpc: (
        name: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
    const result = await (context.supabase as unknown as Rpc).rpc(
      "get_business_outstanding_aging",
      { _business_id: data.business_id },
    );
    if (result.error) throw new Error(result.error.message);
    return agingSnapshot.parse(result.data);
  });
