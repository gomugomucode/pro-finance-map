import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db=new PGlite();
try{
 await db.exec("create role authenticated;create role anonymous");
 await db.exec(readFileSync("tools/neon/private-source-snapshot.sql","utf8"));
 const id="10000000-0000-4000-8000-000000000001";
 const insert=`insert into ledgerly_migration_private.source_snapshot_v21(snapshot_id,source_relation,payload,row_count,fingerprint)
 values($1,$2,$3::jsonb,$4,encode(sha256(convert_to(($3::jsonb)::text,'UTF8')),'hex'))`;
 await db.query(insert,[id,"public.accounts",'[{"balance":1234567890123456789}]',1]);
 await assert.rejects(db.query(insert,[id,"public.profiles","[]",1]),/check constraint/);
 await assert.rejects(db.query(insert,[id,"auth.users","[]",0]),/check constraint/);
 await assert.rejects(db.query(insert,[id,"public.accounts","[]",0]),/duplicate key/);
 await assert.rejects(db.query("update ledgerly_migration_private.source_snapshot_v21 set payload='[]',row_count=0"),/check constraint/);
 for (const role of ["authenticated","anonymous"]){
   await db.exec("set role "+role);
   await assert.rejects(db.query("select * from ledgerly_migration_private.source_snapshot_v21"),/permission denied/);
   await db.exec("reset role");
 }
 assert.equal((await db.query("select payload->0->>'balance' as balance from ledgerly_migration_private.source_snapshot_v21")).rows[0].balance,"1234567890123456789");
 console.log("PASS private snapshot: exact counts, payload fingerprint, duplicate denial, precision and client isolation");
}finally{await db.close();}
