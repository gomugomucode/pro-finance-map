-- Lakebase Postgres schema for KhataFlow on Neon
-- Executed via DATABASE_URL_UNPOOLED (direct connection)
-- Note: neon_activity_events intentionally omits RLS so Neon Realtime sealed live queries succeed.

CREATE TABLE IF NOT EXISTS public.neon_schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.neon_businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NPR',
  fiscal_year_start INTEGER NOT NULL DEFAULT 4,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_neon_businesses_owner
  ON public.neon_businesses (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.neon_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.neon_businesses(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('sale', 'purchase', 'expense', 'payment_in', 'payment_out')),
  party_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'NPR',
  payment_status TEXT NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  notes TEXT NOT NULL DEFAULT '',
  attachment_key TEXT,
  occurred_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_neon_ledger_entries_owner_date
  ON public.neon_ledger_entries (owner_id, occurred_on DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.neon_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES public.neon_businesses(id) ON DELETE SET NULL,
  owner_id TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'uploads',
  object_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  doc_type TEXT NOT NULL DEFAULT 'receipt',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_neon_documents_owner_created
  ON public.neon_documents (owner_id, created_at DESC);

-- Non-RLS table for Neon Realtime live SQL subscriptions (authorized via server-sealed query on owner_id).
CREATE TABLE IF NOT EXISTS public.neon_activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  amount_minor BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'NPR',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_neon_activity_events_owner_created
  ON public.neon_activity_events (owner_id, created_at DESC);
