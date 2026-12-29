// Read-only reconciliation. A historical actor must never be assigned to a different
// live user simply to satisfy a row-count check.
const fingerprint = "encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(id,user_id,entity,entity_id,action,diff,extract(epoch from at))::text,E'\\n' order by id),''),'UTF8')),'hex')";
export const sourceAuditQuery = `with logs as (
 select l.*,case when u.id is null then 'historical' else 'active' end scope
 from public.audit_logs l left join auth.users u on u.id=l.user_id
) select scope,count(*)::int as rows,${fingerprint} fingerprint from logs group by scope`;
export const targetAuditQuery = `with archived as (
 select a.*,case when m.neon_user_id is null then 'historical' else 'active' end scope
 from ledgerly_migration_private.source_tables s
 cross join lateral jsonb_array_elements(s.payload) x
 cross join lateral jsonb_populate_record(null::public.audit_logs,x) a
 left join ledgerly_migration_private.user_mapping m on m.source_user_id=a.user_id
 where s.source_relation='public.audit_logs'
), actual as (
 select a.id,m.source_user_id as user_id,a.entity,a.entity_id,a.action,a.diff,a.at
 from public.audit_logs a left join ledgerly_migration_private.user_mapping m on m.neon_user_id=a.user_id
) select scope,count(*)::int rows,${fingerprint} fingerprint from archived group by scope
union all select 'actual_active',count(*)::int,${fingerprint} from actual`;
export const archiveAccessQuery = `select rolname,
 has_schema_privilege(oid,'ledgerly_migration_private','USAGE') schema_usage,
 has_table_privilege(oid,'ledgerly_migration_private.source_tables','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
 has_any_column_privilege(oid,'ledgerly_migration_private.source_tables','SELECT,INSERT,UPDATE,REFERENCES') table_access
 from pg_roles where rolname in ('authenticated','anonymous','anon')`;
const empty="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
function group(rows,scope){
 const matches=rows.filter(r=>r.scope===scope);
 if(matches.length>1)throw Error("Duplicate audit scope");
 const row=matches[0]??{rows:0,fingerprint:empty};
 if(!Number.isSafeInteger(row.rows)||row.rows<0||!/^[a-f0-9]{64}$/.test(row.fingerprint))throw Error("Invalid audit fingerprint");
 return row;
}
export function verifyAuditHistory(source,target,access,sourceCount,targetCount){
 const a=group(source,"active"), h=group(source,"historical");
 const ta=group(target,"active"),th=group(target,"historical"), app=group(target,"actual_active");
 const same=(x,y)=>x.rows===y.rows&&x.fingerprint===y.fingerprint;
 const archiveMatches=same(a,ta)&&same(h,th)&&String(a.rows+h.rows)===sourceCount;
 const activeMatches=same(a,app)&&String(app.rows)===targetCount;
 const archivePrivate=access.some(r=>r.rolname==="authenticated")&&access.some(r=>["anonymous","anon"].includes(r.rolname))&&access.every(r=>r.schema_usage===false&&r.table_access===false);
 return {sourceActive:a.rows,sourceHistorical:h.rows,archiveActive:ta.rows,archiveHistorical:th.rows,appActive:app.rows,archiveMatches,activeMatches,archivePrivate,reconciled:archiveMatches&&activeMatches&&archivePrivate};
}
