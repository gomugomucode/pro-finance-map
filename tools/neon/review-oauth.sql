-- Isolated review branch only; no financial table permissions are granted.
-- Populate this table privately from SHA-256 hashes of original Google subjects.
CREATE TABLE IF NOT EXISTS ledgerly_migration_private.google_subjects (
  source_user_id uuid PRIMARY KEY REFERENCES ledgerly_migration_private.user_mapping(source_user_id),
  subject_hash text UNIQUE NOT NULL CHECK (subject_hash ~ '^[0-9a-f]{64}$')
);
REVOKE ALL ON ledgerly_migration_private.google_subjects FROM PUBLIC, anonymous, authenticated;
CREATE OR REPLACE FUNCTION public.review_google_identity_verified()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM ledgerly_migration_private.user_mapping m
    JOIN ledgerly_migration_private.google_subjects s USING (source_user_id)
    JOIN neon_auth."user" u ON u.id = m.neon_user_id
    JOIN neon_auth.account a ON a."userId" = u.id
    WHERE u.id = auth.uid()
      AND u."emailVerified" IS TRUE
      AND a."providerId" = 'google'
      AND encode(sha256(convert_to(a."accountId", 'UTF8')), 'hex') = s.subject_hash
  );
$$;
REVOKE ALL ON FUNCTION public.review_google_identity_verified() FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.review_google_identity_verified() TO authenticated;
