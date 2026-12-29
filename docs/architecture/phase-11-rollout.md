# Phase 11 — web staging rollout

Apply `20261229140000_business_write_sync.sql` only on a disposable/staging database first. The web and mobile migration files are identical. No mobile UI change is included. The normal web authentication and data path is unchanged; the native Neon review checkpoint is still deliberately read-only. Do not route production to Neon until the real production domain, Google OAuth client/callback, migrated identity reconciliation, session/sign-out, all tenant roles, storage and write API have been verified with disposable users. The review schema compilation does not grant posting access.

## Pending writes
POS, purchase and expense can retain an exact idempotent request in the currently authenticated tab's session storage. The ledger is authoritative: no writes or balance changes while disconnected. Sync explicitly after reconnecting. The server posts at the current accounting time; no backdated writes, client-generated invoice numbers or reservation. A lost response can be retried with the same request ID. Do not discard an uncertain request before checking the ledger. Sign-out clears pending data after a warning; closing the tab can lose it. This is not a cold-start PWA or full offline CRUD. Do not use a shared terminal without signing out. Offline receipts must be attached separately after posting. Attachments are not part of the transactional posting request.

## Optional automated reminders
Disabled by default. No actual delivery or billing occurs in tests. Deploy the worker on a trusted server/scheduler (one business per process) and choose approved senders for each business. Before enabling: obtain and record explicit channel-specific opt-in via Parties → Reminder; honor opt-outs promptly via Revoke; verify the saved international phone number, carrier availability, message costs, sender identity and approved WhatsApp utility template (one variable, business name). Do not use a shared sender for unrelated businesses unless authorized. The reminder omits balances and links. A customer with an overdue unpaid/partial invoice may receive at most one claim per Nepal calendar week, across both channels; WhatsApp wins if both are configured and consented. Consent changes or phone changes invalidate claims; eligibility is rechecked immediately before sending. A payment or opt-out can still race the external network call. Never send after learning of an opt-out.

Use a dedicated login role with no table access or inherited privileged roles. Provision credentials through your secret manager, not Git. As database administrator, grant only schema usage and execute on these three functions to your dedicated login role (placeholder role name below; do not grant to browser roles or reuse the database owner).
```sql
GRANT USAGE ON SCHEMA public TO ledgerly_reminder_worker;
GRANT EXECUTE ON FUNCTION public.claim_external_reminders(uuid,text[],integer),
  public.read_external_reminder_claim(uuid,uuid),
  public.finish_external_reminder(uuid,uuid,text,text) TO ledgerly_reminder_worker;
```
The worker is a trusted backend: these RPCs can claim for any business ID, so keep its login restricted to the scheduler. Configure TLS certificate verification and do not include URL parameters that weaken TLS. Environment (server only):
- `REMINDER_SEND_ENABLED=true` only after testing and explicit approval to incur message charges.
- `REMINDER_DATABASE_URL`, `REMINDER_BUSINESS_ID`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`.
- `TWILIO_SMS_FROM` (approved E.164 sender), and/or `TWILIO_WHATSAPP_FROM` (approved E.164 sender) plus `TWILIO_WHATSAPP_CONTENT_SID` (approved template).
- Schedule `node tools/reminders/worker.mjs` during local business hours. It claims up to 10 per run, verifies each claim just before dispatch, records provider accepted vs uncertain, not delivered. A timeout, crash or provider error is not automatically re-sent; reconcile claim states in the database/provider first. No delivery callbacks or automatic inbound opt-out webhook yet. Monitor stuck claims and consent handling before enabling.
- Local mock test: `node tools/reminders/worker.test.mjs`. Never point fixture tests at the production database/provider.

## Reports
Date filters use Asia/Kathmandu's modern UTC+05:45 civil day; the configured fiscal start month still uses AD Gregorian months (not Bikram Sambat). Document tax summary includes active issued invoices/bills, excludes returned/cancelled documents, and shows recorded tax and net amounts; not a VAT filing or tax-credit eligibility statement. Validate BS fiscal boundaries and statutory return classifications with a qualified Nepali accountant before adding compliance exports. No production deployment or real OAuth/message verification is part of this code push.
