-- Private, additive pre-cutover manifest. Does not create or link managed Auth users.
-- Store only SHA-256 keys; no emails, passwords, tokens, subjects or raw user IDs.
CREATE SCHEMA IF NOT EXISTS ledgerly_migration_private;
REVOKE ALL ON SCHEMA ledgerly_migration_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS ledgerly_migration_private.google_identity_manifest (
  source_user_key text PRIMARY KEY CHECK (source_user_key ~ '^[0-9a-f]{64}$'),
  subject_key text UNIQUE NOT NULL CHECK (subject_key ~ '^[0-9a-f]{64}$'),
  email_key text UNIQUE NOT NULL CHECK (email_key ~ '^[0-9a-f]{64}$')
);
ALTER TABLE ledgerly_migration_private.google_identity_manifest ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledgerly_migration_private.google_identity_manifest FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anonymous', 'anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ledgerly_migration_private.google_identity_manifest FROM %I', role_name);
    EXECUTE format('REVOKE ALL ON SCHEMA ledgerly_migration_private FROM %I', role_name);
  END LOOP;
END $$;
