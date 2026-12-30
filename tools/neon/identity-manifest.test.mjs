import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
const hash = x => createHash("sha256").update(x).digest("hex");
const db = new PGlite();
try {
 await db.exec(`create role authenticated; create role anonymous; create schema neon_auth;
 create table neon_auth."user"(id uuid primary key,email text,"emailVerified" boolean);
 create table neon_auth.account("userId" uuid,"providerId" text,"accountId" text);`);
 const ddl=readFileSync("tools/neon/identity-manifest.sql","utf8");
 const status=readFileSync("tools/neon/identity-manifest-status.sql","utf8");
 await db.exec(ddl); await db.exec(ddl);
 const read=async()=> (await db.query(status)).rows[0];
 for (let i=1;i<=5;i++) await db.query("insert into ledgerly_migration_private.google_identity_manifest values($1,$2,$3)",[hash("source-"+i),hash("subject-"+i),hash("user"+i+"@example.test")]);
 assert.deepEqual(await read(),{staged_users:5,verified_matches:0,pending_users:5,target_users:0,ready:false});
 const id=i=>"10000000-0000-4000-8000-"+String(i).padStart(12,"0");
 for(let i=1;i<=5;i++){
   await db.query('insert into neon_auth."user" values($1,$2,true)',[id(i),"user"+i+"@example.test"]);
   await db.query('insert into neon_auth.account values($1,\'google\',$2)',[id(i),"subject-"+i]);
 }
 assert.deepEqual(await read(),{staged_users:5,verified_matches:5,pending_users:0,target_users:5,ready:true});
 await db.query('update neon_auth."user" set "emailVerified"=false where id=$1',[id(1)]);
 assert.equal((await read()).ready,false);
 await db.query('update neon_auth."user" set "emailVerified"=true where id=$1',[id(1)]);
 await db.query('update neon_auth."user" set email=$2 where id=$1',[id(1),"wrong@example.test"]);
 assert.equal((await read()).verified_matches,4);
 await db.query('update neon_auth."user" set email=$2 where id=$1',[id(1),"user1@example.test"]);
 await db.query('insert into neon_auth.account values($1,\'google\',$2)',[id(1),"subject-2"]);
 assert.equal((await read()).ready,false);
 await db.query('delete from neon_auth.account where "userId"=$1 and "accountId"=$2',[id(1),"subject-2"]);
 assert.equal((await read()).ready,true);
 await db.exec("set role authenticated");
 await assert.rejects(db.query("select * from ledgerly_migration_private.google_identity_manifest"),/permission denied/);
 await db.exec("reset role; set role anonymous");
 await assert.rejects(db.query("select * from ledgerly_migration_private.google_identity_manifest"),/permission denied/);
 console.log("PASS five-user manifest: exact subject/email, verification, duplicate rejection, private access and readiness");
} finally {await db.close();}
