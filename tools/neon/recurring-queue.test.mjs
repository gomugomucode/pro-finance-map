import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileReviewSchema, splitSql } from './compile-review-schema.mjs';
const db = new PGlite();
const one=async(sql,args=[]) => (await db.query(sql,args)).rows[0];
try {
  await db.exec(`create schema neon_auth; create table neon_auth."user"(id uuid primary key,email text,name text,"emailVerified" boolean default false);
    create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create role authenticated; create role anonymous; alter default privileges revoke execute on functions from public;`);
  for(const {sql} of compileReviewSchema()) for(const statement of splitSql(sql)) await db.exec(statement);
  await db.exec(readFileSync('tools/neon/recurring-queue.sql','utf8'));
  const user='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
  for(const id of [user,other]){
    await db.query('insert into neon_auth."user"(id,email) values($1,$2)',[id,id+'@example.test']);
    await db.query("insert into public.profiles(user_id,base_currency) values($1,'NPR')",[id]);
  }
  const acct=async id=>(await one("insert into public.accounts(user_id,name,type,currency) values($1,'fixture','cash','NPR') returning id",[id])).id;
  const account=await acct(user),foreign=await acct(other);
  async function rule(account,paused=false,auto=true){
    return (await one(`insert into public.recurring_transactions(user_id,name,kind,account_id,amount_minor,currency,frequency,start_date,next_due_date,is_paused,auto_create)
      values($1,'fixture','expense',$2,250,'NPR','monthly',current_date-1,current_date-1,$3,$4) returning id`,[user,account,paused,auto])).id;
  }
  const good=await rule(account),bad=await rule(foreign);
  await rule(account,true); await rule(account,false,false);
  assert.equal((await one('select khataflow_jobs.enqueue_due(50) n')).n,2);
  assert.equal((await one('select khataflow_jobs.enqueue_due(50) n')).n,0);
  const statuses=[(await one('select khataflow_jobs.process_one() s')).s,(await one('select khataflow_jobs.process_one() s')).s].sort();
  assert.deepEqual(statuses,['deferred','posted']);
  assert.equal((await one("select count(*)::int n from public.transactions where user_id=$1",[user])).n,1);
  assert.equal((await one("select state from khataflow_jobs.recurring_jobs where rule_id=$1",[good])).state,'posted');
  assert.equal((await one("select attempts from khataflow_jobs.recurring_jobs where rule_id=$1",[bad])).attempts,1);
  assert.equal((await one('select khataflow_jobs.process_one() s')).s,'empty');
  // A job queued before a user pauses it must never post.
  const paused=await rule(account);
  assert.equal((await one('select khataflow_jobs.enqueue_due(50) n')).n,1);
  await db.query('update public.recurring_transactions set is_paused=true where id=$1',[paused]);
  assert.equal((await one('select khataflow_jobs.process_one() s')).s,'skipped');
  assert.equal((await one("select count(*)::int n from public.transactions")).n,1);
  // Retries are capped, never post or advance the invalid rule.
  const before=(await one('select next_due_date::text as due from public.recurring_transactions where id=$1',[bad])).due;
  for(let attempt=2;attempt<=5;attempt++){
    await db.query("update khataflow_jobs.recurring_jobs set available_at=now()-interval '1 second' where rule_id=$1",[bad]);
    assert.equal((await one('select khataflow_jobs.process_one() s')).s,'deferred');
    const job=await one('select attempts,state,transaction_id from khataflow_jobs.recurring_jobs where rule_id=$1',[bad]);
    assert.equal(job.attempts,attempt);
    assert.equal(job.state,attempt===5?'failed':'pending');
    assert.equal(job.transaction_id,null);
  }
  assert.equal((await one('select next_due_date::text as due from public.recurring_transactions where id=$1',[bad])).due,before);
  assert.equal((await one('select khataflow_jobs.enqueue_due(50) n')).n,0);
  assert.equal((await one('select khataflow_jobs.process_one() s')).s,'empty');
  assert.equal((await one('select count(*)::int n from public.transactions')).n,1);
  for(const role of ['anonymous','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(db.query('select khataflow_jobs.enqueue_due(1)'),/permission denied/);
    await assert.rejects(db.query('select * from khataflow_jobs.recurring_jobs'),/permission denied/);
    await db.exec('reset role');
  }
  console.log('PASS recurring queue: deduplication, atomic posting, tenant scope, pause, bounded terminal retry, private ACL');
} finally { await db.close(); }
