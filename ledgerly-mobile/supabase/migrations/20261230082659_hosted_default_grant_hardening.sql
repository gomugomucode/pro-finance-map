-- Supabase hosted default ACLs can grant TRUNCATE and explicit anon EXECUTE.
-- RLS cannot protect TRUNCATE, and revoking PUBLIC alone does not remove
-- role-specific default grants.
revoke truncate on all tables in schema public from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke truncate on tables from public, anon, authenticated;

do $hardening$
declare fn record;
begin
  for fn in
    select p.oid, p.oid::regprocedure as signature, p.prorettype,
           has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_allowed
    from pg_proc p
    where p.pronamespace='public'::regnamespace and p.prosecdef
      and p.oid <> to_regprocedure('public.read_party_statement_share(text)')
  loop
    -- Preserve intentional signed-in RPC grants previously inherited from PUBLIC.
    if fn.auth_allowed and fn.prorettype <> 'trigger'::regtype then
      execute format('grant execute on function %s to authenticated',fn.signature);
    end if;
    execute format('revoke execute on function %s from public, anon',fn.signature);
    if fn.prorettype = 'trigger'::regtype then
      execute format('revoke execute on function %s from authenticated',fn.signature);
    end if;
  end loop;
end $hardening$;
