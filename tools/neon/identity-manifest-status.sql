-- Operator-only, aggregate status. No raw keys or identities are returned.
WITH target AS (
  SELECT u.id,
    encode(sha256(convert_to(nullif(a."accountId",''),'UTF8')),'hex') subject_key,
    encode(sha256(convert_to(lower(trim(nullif(u.email,''))),'UTF8')),'hex') email_key,
    u."emailVerified" verified
  FROM neon_auth."user" u
  LEFT JOIN neon_auth.account a ON a."userId"=u.id AND a."providerId"='google'
), matched AS (
  SELECT m.source_user_key, count(t.id) FILTER (
    WHERE t.verified IS TRUE AND t.email_key=m.email_key
      AND (SELECT count(*) FROM target z WHERE z.id=t.id)=1
      AND (SELECT count(*) FROM target z WHERE z.subject_key=t.subject_key)=1
      AND (SELECT count(*) FROM target z WHERE z.email_key=t.email_key)=1
  ) AS verified_count
  FROM ledgerly_migration_private.google_identity_manifest m
  LEFT JOIN target t ON t.subject_key=m.subject_key
  GROUP BY m.source_user_key
)
SELECT count(*)::int staged_users,
  count(*) FILTER (WHERE verified_count=1)::int verified_matches,
  count(*) FILTER (WHERE verified_count<>1)::int pending_users,
  (SELECT count(DISTINCT id)::int FROM target) target_users,
  count(*)>0 AND bool_and(verified_count=1)
    AND count(*)=(SELECT count(DISTINCT id) FROM target) AS ready
FROM matched;
