import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { compileReviewSchema, splitSql } from './compile-review-schema.mjs';
const db = new PGlite();
try {
  await db.exec(`create schema neon_auth; create table neon_auth."user"(id uuid primary key, email text, name text); create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create role authenticated; alter default privileges revoke execute on functions from public;`);
  for (const {name,sql} of compileReviewSchema()) {try {for (const s of splitSql(sql)) await db.exec(s)} catch(e){throw Error(name+': '+e.message)}}
  const {rows:[r]} = await db.query(`select count(*)::int as tables, count(*) filter(where not c.relrowsecurity)::int as no_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'`);
  assert.equal(r.no_rls,0); assert.ok(r.tables>=50); console.log('PASS canonical review schema', r);
} finally {await db.close()}
