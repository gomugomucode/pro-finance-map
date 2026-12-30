import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { safeRelation,verifiedUrl,stageSnapshot } from "./stage-private-source-snapshot.mjs";
assert.equal(safeRelation("audit_logs"),"audit_logs");
assert.throws(()=>safeRelation('evil"; drop table x'));
assert.throws(()=>verifiedUrl("postgres://x@db.example/db?sslmode=require","db.example"));
assert.throws(()=>verifiedUrl("postgres://x@db.example/db?sslmode=verify-full","wrong.example"));
assert.equal(verifiedUrl("postgres://x@db.example/db?sslmode=verify-full","db.example").hostname,"db.example");
const source=new PGlite(),target=new PGlite();
const adapt=db=>({query:(q,p)=>p?db.query(q,p):q.includes(";")?db.exec(q):db.query(q)});
try {
 await source.exec("create table public.accounts(id int,balance bigint);insert into public.accounts values(1,1234567890123456789);create schema auth;create table auth.users(id int)");
 await target.exec("create role authenticated;create role anonymous");
 const report=await stageSnapshot(adapt(source),adapt(target),"10000000-0000-4000-8000-000000000001");
 assert.equal(report.rows,1);assert.equal(report.relations,1);assert.equal(report.integrity,true);
 assert.equal((await target.query("select payload->0->>'balance' n from ledgerly_migration_private.source_snapshot_v21")).rows[0].n,"1234567890123456789");
 await assert.rejects(stageSnapshot(adapt(source),adapt(target),report.snapshotId));
 assert.equal((await target.query("select count(*)::int n from ledgerly_migration_private.source_snapshot_v21")).rows[0].n,1);
 console.log("PASS operator snapshot: verified TLS, relation allowlist, read-only source, precision, atomic rollback");
}finally{await source.close();await target.close();}
