import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireNeonAuth } from "@/integrations/neon/auth-middleware";

export interface NeonBusinessRecord {
  id: string;
  owner_id: string;
  name: string;
  currency: string;
  fiscal_year_start: number;
  created_at: string;
}

export interface NeonLedgerEntryRecord {
  id: string;
  business_id: string;
  owner_id: string;
  entry_type: "sale" | "purchase" | "expense" | "payment_in" | "payment_out";
  party_name: string;
  category: string;
  amount_minor: number;
  currency: string;
  payment_status: "paid" | "partial" | "unpaid";
  notes: string;
  occurred_on: string;
  created_at: string;
}

export interface NeonDocumentRecord {
  id: string;
  business_id: string | null;
  owner_id: string;
  bucket: string;
  object_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  doc_type: string;
  notes: string;
  created_at: string;
}

export const getNeonSessionProfile = createServerFn({ method: "GET" }).handler(async () => {
  const { resolveNeonSessionFromRequest } = await import("@/integrations/neon/auth.server");
  return resolveNeonSessionFromRequest();
});

export const getNeonBusinessWorkspace = createServerFn({ method: "GET" })
  .middleware([requireNeonAuth])
  .handler(async ({ context }) => {
    const { withPgTransaction } = await import("@/integrations/neon/db.server");
    const { loadActivityEventsAndSeal } = await import("@/integrations/neon/realtime.server");
    const userId = context.neonUser.id;

    const { business, entries, documents } = await withPgTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);

      let bizRes = await client.query<{
        id: string;
        owner_id: string;
        name: string;
        currency: string;
        fiscal_year_start: number;
        created_at: string;
      }>(
        "SELECT id, owner_id, name, currency, fiscal_year_start, created_at::text AS created_at FROM public.neon_businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1",
        [userId],
      );

      if (bizRes.rows.length === 0) {
        bizRes = await client.query(
          `INSERT INTO public.neon_businesses (owner_id, name, currency)
           VALUES ($1, $2, 'NPR')
           RETURNING id, owner_id, name, currency, fiscal_year_start, created_at::text AS created_at`,
          [
            userId,
            context.neonUser.name ? `${context.neonUser.name}'s KhataFlow` : "KhataFlow Workspace",
          ],
        );
        await client.query(
          `INSERT INTO public.neon_activity_events (owner_id, event_type, title, amount_minor, currency)
           VALUES ($1, 'workspace_initialized', 'Initialized KhataFlow Lakebase workspace', 0, 'NPR')`,
          [userId],
        );
      }

      const activeBiz = bizRes.rows[0];

      const [entriesRes, docsRes] = await Promise.all([
        client.query<{
          id: string;
          business_id: string;
          owner_id: string;
          entry_type: NeonLedgerEntryRecord["entry_type"];
          party_name: string;
          category: string;
          amount_minor: string;
          currency: string;
          payment_status: NeonLedgerEntryRecord["payment_status"];
          notes: string;
          occurred_on: string;
          created_at: string;
        }>(
          `SELECT id, business_id, owner_id, entry_type, party_name, category,
                  amount_minor::text AS amount_minor, currency, payment_status, notes,
                  occurred_on::text AS occurred_on, created_at::text AS created_at
           FROM public.neon_ledger_entries
           WHERE owner_id = $1 AND business_id = $2
           ORDER BY occurred_on DESC, created_at DESC
           LIMIT 50`,
          [userId, activeBiz.id],
        ),
        client.query<NeonDocumentRecord>(
          `SELECT id, business_id, owner_id, bucket, object_key, file_name, content_type,
                  size_bytes, doc_type, notes, created_at::text AS created_at
           FROM public.neon_documents
           WHERE owner_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [userId],
        ),
      ]);

      return {
        business: activeBiz,
        entries: entriesRes.rows.map((row) => ({
          ...row,
          amount_minor: Number(row.amount_minor ?? 0),
        })),
        documents: docsRes.rows,
      };
    });

    const realtimeSeed = await loadActivityEventsAndSeal(userId);

    return {
      user: context.neonUser,
      business,
      entries,
      documents,
      realtimeSeed,
    };
  });

const ledgerEntryInput = z.object({
  entry_type: z.enum(["sale", "purchase", "expense", "payment_in", "payment_out"]),
  party_name: z.string().trim().max(120).default(""),
  category: z.string().trim().min(1).max(80).default("General"),
  amount_minor: z.number().int().min(1).max(100_000_000_000),
  currency: z.string().trim().min(3).max(6).default("NPR"),
  payment_status: z.enum(["paid", "partial", "unpaid"]).default("paid"),
  notes: z.string().trim().max(500).default(""),
  occurred_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const createNeonLedgerEntry = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .validator((v: unknown) => ledgerEntryInput.parse(v))
  .handler(async ({ data, context }) => {
    const { withPgTransaction } = await import("@/integrations/neon/db.server");
    const userId = context.neonUser.id;
    const occurredOn = data.occurred_on ?? new Date().toISOString().slice(0, 10);

    return withPgTransaction(async (client) => {
      let bizRes = await client.query<{ id: string }>(
        "SELECT id FROM public.neon_businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1",
        [userId],
      );
      if (bizRes.rows.length === 0) {
        bizRes = await client.query<{ id: string }>(
          "INSERT INTO public.neon_businesses (owner_id, name, currency) VALUES ($1, $2, $3) RETURNING id",
          [userId, "KhataFlow Workspace", data.currency],
        );
      }
      const businessId = bizRes.rows[0].id;

      const entryRes = await client.query<{
        id: string;
        business_id: string;
        owner_id: string;
        entry_type: NeonLedgerEntryRecord["entry_type"];
        party_name: string;
        category: string;
        amount_minor: string;
        currency: string;
        payment_status: NeonLedgerEntryRecord["payment_status"];
        notes: string;
        occurred_on: string;
        created_at: string;
      }>(
        `INSERT INTO public.neon_ledger_entries
           (business_id, owner_id, entry_type, party_name, category, amount_minor, currency, payment_status, notes, occurred_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date)
         RETURNING id, business_id, owner_id, entry_type, party_name, category,
                   amount_minor::text AS amount_minor, currency, payment_status, notes,
                   occurred_on::text AS occurred_on, created_at::text AS created_at`,
        [
          businessId,
          userId,
          data.entry_type,
          data.party_name,
          data.category,
          data.amount_minor,
          data.currency,
          data.payment_status,
          data.notes,
          occurredOn,
        ],
      );

      const label = data.party_name
        ? `${data.entry_type.toUpperCase()}: ${data.party_name} (${data.category})`
        : `${data.entry_type.toUpperCase()}: ${data.category}`;

      const evtRes = await client.query<{ txid: string }>(
        `INSERT INTO public.neon_activity_events
           (owner_id, event_type, title, amount_minor, currency, metadata_json)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING pg_current_xact_id()::text AS txid`,
        [
          userId,
          `ledger_${data.entry_type}`,
          label,
          data.amount_minor,
          data.currency,
          JSON.stringify({ entryId: entryRes.rows[0].id, paymentStatus: data.payment_status }),
        ],
      );

      return {
        entry: {
          ...entryRes.rows[0],
          amount_minor: Number(entryRes.rows[0].amount_minor),
        },
        txid: evtRes.rows[0].txid,
      };
    });
  });

export const listNeonDocuments = createServerFn({ method: "GET" })
  .middleware([requireNeonAuth])
  .handler(async ({ context }) => {
    const { pgQuery } = await import("@/integrations/neon/db.server");
    const { rows } = await pgQuery<NeonDocumentRecord>(
      `SELECT id, business_id, owner_id, bucket, object_key, file_name, content_type,
              size_bytes, doc_type, notes, created_at::text AS created_at
       FROM public.neon_documents
       WHERE owner_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [context.neonUser.id],
    );
    return rows;
  });

export const getNeonDocumentSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .validator((v: unknown) => z.object({ document_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { pgQuery } = await import("@/integrations/neon/db.server");
    const { getNeonSignedDownloadUrl } = await import("@/integrations/neon/storage.server");
    const { rows } = await pgQuery<{ object_key: string; bucket: string }>(
      "SELECT object_key, bucket FROM public.neon_documents WHERE id = $1 AND owner_id = $2 LIMIT 1",
      [data.document_id, context.neonUser.id],
    );
    if (rows.length === 0) {
      throw new Error("Document not found");
    }
    const signedUrl = await getNeonSignedDownloadUrl(rows[0].object_key, 300, rows[0].bucket);
    return { signedUrl };
  });

export const deleteNeonDocument = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .validator((v: unknown) => z.object({ document_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { withPgTransaction } = await import("@/integrations/neon/db.server");
    const { deleteNeonObject } = await import("@/integrations/neon/storage.server");

    const deleted = await withPgTransaction(async (client) => {
      const res = await client.query<{ object_key: string; bucket: string; file_name: string }>(
        "DELETE FROM public.neon_documents WHERE id = $1 AND owner_id = $2 RETURNING object_key, bucket, file_name",
        [data.document_id, context.neonUser.id],
      );
      if (res.rows.length === 0) {
        throw new Error("Document not found");
      }
      await client.query(
        `INSERT INTO public.neon_activity_events (owner_id, event_type, title, amount_minor, currency)
         VALUES ($1, 'document_deleted', $2, 0, 'NPR')`,
        [context.neonUser.id, `Deleted ${res.rows[0].file_name}`],
      );
      return res.rows[0];
    });

    await deleteNeonObject(deleted.object_key, deleted.bucket);
    return { ok: true };
  });

export const sealNeonActivityFeed = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .handler(async ({ context }) => {
    const { sealActivityEventsQuery } = await import("@/integrations/neon/realtime.server");
    return sealActivityEventsQuery(context.neonUser.id);
  });

export const invokeNeonFunctionAction = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .validator((v: unknown) =>
    z
      .object({
        slug: z.enum(["hello", "khataapi"]),
        path: z.string().default("/"),
        bearerToken: z.string().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { invokeNeonFunction } = await import("@/integrations/neon/functions.server");
    const res = await invokeNeonFunction({
      slug: data.slug,
      path: data.path,
      bearerToken: data.bearerToken ?? null,
    });
    return {
      ok: res.ok,
      status: res.status,
      url: res.url,
      dataText: typeof res.data === "string" ? res.data : JSON.stringify(res.data, null, 2),
    };
  });

export const checkNeonAiGatewayStatus = createServerFn({ method: "GET" })
  .middleware([requireNeonAuth])
  .handler(async () => {
    const { listAiGatewayModels } = await import("@/integrations/neon/ai.server");
    return listAiGatewayModels();
  });

export const askNeonAiCopilot = createServerFn({ method: "POST" })
  .middleware([requireNeonAuth])
  .validator((v: unknown) =>
    z
      .object({
        prompt: z.string().trim().min(1).max(600),
        model: z.string().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { pgQuery } = await import("@/integrations/neon/db.server");
    const { askAiGateway } = await import("@/integrations/neon/ai.server");

    const { rows } = await pgQuery<{
      entry_type: string;
      total_minor: string;
      cnt: string;
    }>(
      `SELECT entry_type, COALESCE(SUM(amount_minor), 0)::text AS total_minor, COUNT(*)::text AS cnt
       FROM public.neon_ledger_entries
       WHERE owner_id = $1
       GROUP BY entry_type`,
      [context.neonUser.id],
    );

    const summary =
      rows.length > 0
        ? rows
            .map((r) => `${r.entry_type}: ${Number(r.total_minor) / 100} NPR (${r.cnt} entries)`)
            .join("; ")
        : "No ledger entries recorded yet.";

    return askAiGateway({
      prompt: data.prompt,
      contextSummary: summary,
      model: data.model,
    });
  });
