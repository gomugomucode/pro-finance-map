import pg from "pg";
import { pathToFileURL } from "node:url";
import { sourceAuditQuery,targetAuditQuery,archiveAccessQuery,verifyAuditHistory } from "./reconcile-audit-history.mjs";

import { financialRelations,financialFingerprintQuery,verifyFinancialHistory } from "./reconcile-financial-history.mjs";

// Never print URLs, user IDs, document rows, fingerprints or authentication material.
// Run during the controlled migration freeze; independent snapshots are not atomic across databases.
export function compareCounts(source, target, sourceUsers, targetUsers, mappedUsers) {
 const discrepancies=Object.keys(source).sort().filter(name=>source[name]!==target[name])
   .map(name=>({relation:name,source:source[name],target:target[name]??null}));
 const identityCountsMatch=sourceUsers===targetUsers && sourceUsers===mappedUsers;
 return {tablesChecked:Object.keys(source).length,discrepancies,sourceUsers,targetUsers,mappedUsers,identityCountsMatch,
   countsMatch: discrepancies.length===0 && identityCountsMatch};
}
const quote = name => '"' + name.replaceAll('"','""') + '"';
async function inspect(url, names, target) {
 const parsed=new URL(url);
 if(!["postgres:","postgresql:"].includes(parsed.protocol) || parsed.searchParams.get("sslmode")!=="verify-full")
  throw Error("Use PostgreSQL URLs with sslmode=verify-full");
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:10000,statement_timeout:30000});
 await client.connect();
 try {
  await client.query("begin isolation level repeatable read read only");
  await client.query("set local time zone 'UTC'");
  const catalog=(await client.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map(r=>r.tablename);
  const counts=Object.create(null);
  for(const name of names??catalog){
    if(catalog.includes(name))counts[name]=(await client.query("select count(*)::text n from public."+quote(name))).rows[0].n;
  }
  const users=(await client.query(target?'select count(*)::text n from neon_auth."user"':'select count(*)::text n from auth.users')).rows[0].n;
  let mapped=null;
  if(target && (await client.query("select to_regclass('ledgerly_migration_private.user_mapping') is not null present")).rows[0].present)
   mapped=(await client.query("select count(*)::text n from ledgerly_migration_private.user_mapping")).rows[0].n;
  let audit=null,archiveAccess=null;
  if(catalog.includes("audit_logs")){
   if(target){
    const exists=(await client.query("select to_regclass('ledgerly_migration_private.source_tables') is not null present")).rows[0].present;
    if(exists&&mapped!==null){audit=(await client.query(targetAuditQuery)).rows;archiveAccess=(await client.query(archiveAccessQuery)).rows;}
   }else audit=(await client.query(sourceAuditQuery)).rows;
  }
  const financial=financialRelations.every(n=>catalog.includes(n))&&(!target||mapped!==null)
    ? (await client.query(financialFingerprintQuery(target))).rows : null;
  return {counts,users,mapped,audit,archiveAccess,financial};
 } finally {await client.end();}
}
async function main(){
 try{
  const source=await inspect(process.env.SOURCE_DATABASE_URL,undefined,false);
  const target=await inspect(process.env.TARGET_DATABASE_URL,Object.keys(source.counts),true);
  const result=compareCounts(source.counts,target.counts,source.users,target.users,target.mapped);
  const audit=source.audit&&target.audit&&target.archiveAccess
    ? verifyAuditHistory(source.audit,target.audit,target.archiveAccess,source.counts.audit_logs,target.counts.audit_logs)
    : null;
  const unresolved=result.discrepancies.filter(d=>d.relation!=="audit_logs"||!audit?.reconciled);
  const financial=source.financial&&target.financial?verifyFinancialHistory(source.financial,target.financial,source.counts,target.counts):null;
  const reconciliationCheck=financial?.reconciled===true&&result.identityCountsMatch&&unresolved.length===0&&(!source.audit||audit?.reconciled===true);
  console.log(JSON.stringify({...result,audit,financial,unresolved,reconciliationCheck},null,2));
  console.log("Financial row fingerprints and audit archive parity do not prove identity subject mapping or reconciled balances.");
  if(!reconciliationCheck)process.exitCode=1;
 }catch{console.error("Reconciliation failed. Check read-only database access, target schema, and verified TLS configuration.");process.exitCode=1;}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main();
