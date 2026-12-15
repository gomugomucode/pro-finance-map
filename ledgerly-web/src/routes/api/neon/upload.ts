import { createFileRoute } from "@tanstack/react-router";
import { resolveNeonSessionFromRequest } from "@/integrations/neon/auth.server";
import { withPgTransaction } from "@/integrations/neon/db.server";
import { NEON_UPLOADS_BUCKET, uploadNeonObject } from "@/integrations/neon/storage.server";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const Route = createFileRoute("/api/neon/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await resolveNeonSessionFromRequest(request);
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const formData = await request.formData();
        const file = formData.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "Missing multipart file field 'file'" }, { status: 400 });
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          return Response.json({ error: "File exceeds 15 MB limit" }, { status: 400 });
        }

        const docType = String(formData.get("docType") || "receipt").slice(0, 40);
        const notes = String(formData.get("notes") || "").slice(0, 500);
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_") || "upload.bin";
        const key = `users/${user.id}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}_${safeName}`;
        const contentType = file.type || "application/octet-stream";
        const buffer = Buffer.from(await file.arrayBuffer());

        await uploadNeonObject({
          key,
          body: buffer,
          contentType,
        });

        const saved = await withPgTransaction(async (client) => {
          const bizRes = await client.query<{ id: string }>(
            "SELECT id FROM public.neon_businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1",
            [user.id],
          );
          let businessId = bizRes.rows[0]?.id ?? null;
          if (!businessId) {
            const createdBiz = await client.query<{ id: string }>(
              "INSERT INTO public.neon_businesses (owner_id, name, currency) VALUES ($1, $2, 'NPR') RETURNING id",
              [user.id, "KhataFlow Workspace"],
            );
            businessId = createdBiz.rows[0].id;
          }

          const docRes = await client.query<{
            id: string;
            object_key: string;
            file_name: string;
            content_type: string;
            size_bytes: number;
            doc_type: string;
            created_at: string;
          }>(
            `INSERT INTO public.neon_documents
               (business_id, owner_id, bucket, object_key, file_name, content_type, size_bytes, doc_type, notes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             RETURNING id, object_key, file_name, content_type, size_bytes, doc_type, created_at::text AS created_at`,
            [
              businessId,
              user.id,
              NEON_UPLOADS_BUCKET,
              key,
              file.name,
              contentType,
              file.size,
              docType,
              notes,
            ],
          );

          const evtRes = await client.query<{ txid: string }>(
            `INSERT INTO public.neon_activity_events
               (owner_id, event_type, title, amount_minor, currency, metadata_json)
             VALUES ($1, 'document_uploaded', $2, 0, 'NPR', $3)
             RETURNING pg_current_xact_id()::text AS txid`,
            [
              user.id,
              `Uploaded ${file.name} (${docType})`,
              JSON.stringify({ objectKey: key, sizeBytes: file.size }),
            ],
          );

          return { document: docRes.rows[0], txid: evtRes.rows[0].txid };
        });

        return Response.json({
          ok: true,
          bucket: NEON_UPLOADS_BUCKET,
          document: saved.document,
          txid: saved.txid,
        });
      },
    },
  },
});
