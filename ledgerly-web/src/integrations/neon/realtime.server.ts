import { ensureNeonEnvLoaded } from "./env.server";
import { createRealtime, rawSql, type SealedLiveQuery } from "@neon/realtime/server";
import { getDatabaseName, pgQuery } from "./db.server";

export interface NeonActivityEventRow {
  id: string;
  owner_id: string;
  event_type: string;
  title: string;
  amount_minor: string;
  currency: string;
  metadata_json: string;
  created_at: Date | string;
}

let realtimeServer: ReturnType<typeof createRealtime> | undefined;

export function getRealtimeServer() {
  ensureNeonEnvLoaded();
  if (!realtimeServer) {
    const secret = process.env.NEON_REALTIME_SECRET;
    if (!secret) {
      throw new Error("Missing NEON_REALTIME_SECRET environment variable.");
    }
    realtimeServer = createRealtime({
      secret,
      db: getDatabaseName(),
    });
  }
  return realtimeServer;
}

export function activityEventsQuery(ownerId: string) {
  return rawSql<NeonActivityEventRow>(
    `SELECT id, owner_id, event_type, title, amount_minor, currency, metadata_json, created_at::text AS created_at
     FROM public.neon_activity_events
     WHERE owner_id = $1
     ORDER BY created_at DESC
     LIMIT 25`,
    [ownerId],
  );
}

export async function sealActivityEventsQuery(
  ownerId: string,
): Promise<SealedLiveQuery<NeonActivityEventRow>> {
  const query = activityEventsQuery(ownerId);
  return getRealtimeServer().seal({ query });
}

export async function loadActivityEventsAndSeal(ownerId: string): Promise<{
  initialData: NeonActivityEventRow[];
  sealedQuery: SealedLiveQuery<NeonActivityEventRow>;
}> {
  const query = activityEventsQuery(ownerId);
  const paramValues = query.parameters.map((p) => p.value);
  const [rowsResult, sealedQuery] = await Promise.all([
    pgQuery<NeonActivityEventRow>(query.sql, paramValues),
    getRealtimeServer().seal({ query }),
  ]);

  const initialData = rowsResult.rows.map((row) => ({
    ...row,
    amount_minor: String(row.amount_minor ?? "0"),
    created_at: String(row.created_at),
  }));

  return { initialData, sealedQuery };
}
