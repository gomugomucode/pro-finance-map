import pg from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Only application public tables; never dump auth, storage, or credentials.
// Keep source online; this is a point-in-time archive, not the cutover import.
export function safeRelation(name) {
 if (typeof name !== "string" || !/^[a-z_]+$/.test(name)) throw Error("Unsupported relation");
 return name;
}
export function verifiedUrl(value, expectedHost) {
 const url = new URL(value);
 if (!expectedHost || url.hostname !== expectedHost || !["postgres:", "postgresql:"].includes(url.protocol) ||
   url.searchParams.get("sslmode") !== "verify-full") throw Error("Require exact expected hostname and verified TLS");
 return url;
}
export async function stageSnapshot(source, target, snapshotId) {
 await source.query("begin isolation level repeatable read read only");
 let begun=false;
 try {
   await source.query("set local time zone 'UTC'");
   const names=(await source.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map(r=>safeRelation(r.tablename));
   if (!names.length) throw Error("Empty source catalog");
   await target.query("begin");
   begun=true;
   await target.query(readFileSync(new URL("./private-source-snapshot.sql",import.meta.url),"utf8"));
   let total=0;
   for (const n of names) {
     const {rows:[r]}=await source.query(`select jsonb_array_length(p) as n,encode(sha256(convert_to(p::text,'UTF8')),'hex') as fingerprint,p::text as payload
      from (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text collate "C"),'[]'::jsonb) p from public."${n}" t) q`);
     // SQL text remains parameterized; numeric values inside the JSON are never parsed/reserialized.
     await target.query("insert into ledgerly_migration_private.source_snapshot_v21(snapshot_id,source_relation,payload,row_count,fingerprint) values($1,$2,$3::jsonb,$4,$5)",[snapshotId,"public."+n,r.payload,r.n,r.fingerprint]);
     total+=r.n;
   }
   const {rows:[check]}=await target.query("select count(*)::int relations,coalesce(sum(row_count),0)::int rows,bool_and(fingerprint=encode(sha256(convert_to(payload::text,'UTF8')),'hex')) integrity from ledgerly_migration_private.source_snapshot_v21 where snapshot_id=$1",[snapshotId]);
   if(check.relations!==names.length||check.rows!==total||check.integrity!==true) throw Error("Snapshot parity failed");
   await source.query("rollback");
   await target.query("commit"); begun=false;
   return {snapshotId,...check};
 } catch(e) {
   if(begun) await target.query("rollback").catch(()=>{});
   await source.query("rollback").catch(()=>{});
   throw e;
 }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 let source,target;
 try {
   if(!process.argv.includes("--apply")) throw Error("Explicit --apply required");
   const a=verifiedUrl(process.env.SOURCE_DATABASE_URL,process.env.EXPECTED_SOURCE_HOST);
   const b=verifiedUrl(process.env.TARGET_DATABASE_URL,process.env.EXPECTED_TARGET_HOST);
   if(a.hostname===b.hostname || !b.hostname.endsWith(".neon.tech")) throw Error("Distinct Neon target required");
   source=new pg.Client({connectionString:a.href,connectionTimeoutMillis:10000,statement_timeout:60000});
   target=new pg.Client({connectionString:b.href,connectionTimeoutMillis:10000,statement_timeout:60000});
   await source.connect();await target.connect();
   console.log(JSON.stringify(await stageSnapshot(source,target,randomUUID())));
 } catch { console.error("Private snapshot aborted. Check authorized database connectivity, verified TLS and schema. No row values printed.");process.exitCode=1; }
 finally{await source?.end().catch(()=>{});await target?.end().catch(()=>{});}
}
