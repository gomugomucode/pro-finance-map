-- Staging migration checkpoint only. Requires review-oauth.sql and canonical review schema.
-- Return only permission flags for a user's own active workspaces, never rows,
-- balances, IDs, names, contacts or other financial data. No base grants.
CREATE OR REPLACE FUNCTION public.review_business_access()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.review_google_identity_verified() THEN
    RAISE EXCEPTION 'Verified migrated Google identity required' USING ERRCODE='42501';
  END IF;
  WITH reachable AS (
    SELECT b.id, CASE WHEN b.owner_id=auth.uid() THEN 'owner'
      ELSE CASE WHEN r.is_system THEN r.key ELSE 'custom' END END AS role_key
    FROM public.businesses b
    LEFT JOIN public.business_members m ON m.business_id=b.id
      AND m.user_id=auth.uid() AND m.status='active'
    LEFT JOIN public.roles r ON r.id=m.role_id
      AND (r.business_id=b.id OR (r.business_id IS NULL AND r.is_system))
      AND r.key<>'owner'
    WHERE b.owner_id=auth.uid() OR r.id IS NOT NULL
  ), workspaces AS (
    SELECT DISTINCT id, role_key FROM reachable
  ), summarized AS (
    SELECT w.id,w.role_key,
      coalesce((SELECT jsonb_agg(p.code ORDER BY p.code)
        FROM public.permissions p WHERE public.has_business_permission(w.id,p.code)), '[]'::jsonb) AS permissions
    FROM (SELECT * FROM workspaces ORDER BY id,role_key LIMIT 101) w
  )
  SELECT jsonb_build_object('workspaces',coalesce(jsonb_agg(
    jsonb_build_object('role',role_key,'permissions',permissions) ORDER BY id,role_key),'[]'::jsonb))
    INTO result FROM summarized;
  IF jsonb_array_length(result->'workspaces')>100 THEN RAISE EXCEPTION 'Review workspace limit exceeded'; END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.review_business_access() FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.review_business_access() TO authenticated;
