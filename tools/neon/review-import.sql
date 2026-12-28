-- Review branch only. Run in one transaction only after private archive and identity map have been verified.
-- No data is embedded here; the source archive must already be present.
BEGIN;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x LEFT JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation NOT IN ('public.currencies','public.audit_logs') AND m.neon_user_id IS NULL) THEN RAISE EXCEPTION 'Unmapped financial records'; END IF; END $$;

ALTER TABLE public.profiles DISABLE TRIGGER USER;

ALTER TABLE public.accounts DISABLE TRIGGER USER;

ALTER TABLE public.categories DISABLE TRIGGER USER;

ALTER TABLE public.merchants DISABLE TRIGGER USER;

ALTER TABLE public.transactions DISABLE TRIGGER USER;

ALTER TABLE public.audit_logs DISABLE TRIGGER USER;

INSERT INTO public.currencies SELECT (jsonb_populate_record(null::public.currencies,x)).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x WHERE s.source_relation='public.currencies' ON CONFLICT (code) DO NOTHING;

INSERT INTO public.profiles SELECT (jsonb_populate_record(null::public.profiles,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.profiles';

INSERT INTO public.accounts SELECT (jsonb_populate_record(null::public.accounts,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.accounts';

INSERT INTO public.categories SELECT (jsonb_populate_record(null::public.categories,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.categories';

INSERT INTO public.merchants SELECT (jsonb_populate_record(null::public.merchants,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.merchants';

INSERT INTO public.transactions SELECT (jsonb_populate_record(null::public.transactions,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.transactions';

INSERT INTO public.audit_logs SELECT (jsonb_populate_record(null::public.audit_logs,jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)))).* FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.audit_logs';

ALTER TABLE public.profiles ENABLE TRIGGER USER;

ALTER TABLE public.accounts ENABLE TRIGGER USER;

ALTER TABLE public.categories ENABLE TRIGGER USER;

ALTER TABLE public.merchants ENABLE TRIGGER USER;

ALTER TABLE public.transactions ENABLE TRIGGER USER;

ALTER TABLE public.audit_logs ENABLE TRIGGER USER;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.currencies t EXCEPT SELECT x FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x  WHERE s.source_relation='public.currencies') OR EXISTS (SELECT x FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x  WHERE s.source_relation='public.currencies' EXCEPT SELECT to_jsonb(t) FROM public.currencies t) THEN RAISE EXCEPTION 'Reconciliation mismatch: currencies'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.profiles t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.profiles') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.profiles' EXCEPT SELECT to_jsonb(t) FROM public.profiles t) THEN RAISE EXCEPTION 'Reconciliation mismatch: profiles'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.accounts t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.accounts') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.accounts' EXCEPT SELECT to_jsonb(t) FROM public.accounts t) THEN RAISE EXCEPTION 'Reconciliation mismatch: accounts'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.categories t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.categories') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.categories' EXCEPT SELECT to_jsonb(t) FROM public.categories t) THEN RAISE EXCEPTION 'Reconciliation mismatch: categories'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.merchants t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.merchants') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.merchants' EXCEPT SELECT to_jsonb(t) FROM public.merchants t) THEN RAISE EXCEPTION 'Reconciliation mismatch: merchants'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.transactions t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.transactions') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.transactions' EXCEPT SELECT to_jsonb(t) FROM public.transactions t) THEN RAISE EXCEPTION 'Reconciliation mismatch: transactions'; END IF; END $$;

DO $$ BEGIN IF EXISTS (SELECT to_jsonb(t) FROM public.audit_logs t EXCEPT SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.audit_logs') OR EXISTS (SELECT jsonb_set(x,'{user_id}',to_jsonb(m.neon_user_id)) FROM ledgerly_migration_private.source_tables s CROSS JOIN LATERAL jsonb_array_elements(s.payload) x JOIN ledgerly_migration_private.user_mapping m ON m.source_user_id::text=x->>'user_id' WHERE s.source_relation='public.audit_logs' EXCEPT SELECT to_jsonb(t) FROM public.audit_logs t) THEN RAISE EXCEPTION 'Reconciliation mismatch: audit_logs'; END IF; END $$;

select 'currencies' as relation,count(*) as rows from public.currencies union all select 'profiles' as relation,count(*) as rows from public.profiles union all select 'accounts' as relation,count(*) as rows from public.accounts union all select 'categories' as relation,count(*) as rows from public.categories union all select 'merchants' as relation,count(*) as rows from public.merchants union all select 'transactions' as relation,count(*) as rows from public.transactions union all select 'audit_logs' as relation,count(*) as rows from public.audit_logs;
COMMIT;
