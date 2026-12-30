-- Additive operator-only staging. Public app tables and managed Auth are not modified.
-- A snapshot is not a cutover; source must be frozen and re-reconciled before import.
CREATE SCHEMA IF NOT EXISTS ledgerly_migration_private;
REVOKE ALL ON SCHEMA ledgerly_migration_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS ledgerly_migration_private.source_snapshot_v21 (
  snapshot_id uuid NOT NULL,
  source_relation text NOT NULL CHECK (source_relation ~ '^public[.][a-z_]+$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'array'),
  row_count integer NOT NULL CHECK (row_count >= 0 AND row_count = jsonb_array_length(payload)),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$' AND fingerprint = encode(sha256(convert_to(payload::text,'UTF8')),'hex')),
  captured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(snapshot_id,source_relation)
);
ALTER TABLE ledgerly_migration_private.source_snapshot_v21 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledgerly_migration_private.source_snapshot_v21 FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anonymous','anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ledgerly_migration_private.source_snapshot_v21 FROM %I', role_name);
    EXECUTE format('REVOKE ALL ON SCHEMA ledgerly_migration_private FROM %I', role_name);
  END LOOP;
END $$;
