import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileReviewSchema, splitSql } from './compile-review-schema.mjs';
const db = new PGlite();
try {
  await db.exec(`create schema neon_auth; create table neon_auth."user"(id uuid primary key, email text, name text, "emailVerified" boolean default false); create table neon_auth.account ("userId" uuid, "providerId" text, "accountId" text); create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create role authenticated; create role anonymous; alter default privileges revoke execute on functions from public;`);
  for (const {name,sql} of compileReviewSchema()) {try {for (const s of splitSql(sql)) await db.exec(s)} catch(e){throw Error(name+': '+e.message)}}
  // The hosted ACL migration must compile without an anon role and must not grant
  // TRUNCATE or direct SECURITY DEFINER execution in the isolated review.
  const acl = (await db.query(`select count(*)::int as violations from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
    and (has_table_privilege('anonymous',c.oid,'TRUNCATE') or has_table_privilege('authenticated',c.oid,'TRUNCATE'))`)).rows[0];
  assert.equal(acl.violations, 0);
  const {rows:[r]} = await db.query(`select count(*)::int as tables, count(*) filter(where not c.relrowsecurity)::int as no_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'`);
  assert.equal(r.no_rls,0); assert.ok(r.tables>=50); console.log('PASS canonical review schema', r);

  await db.exec(`create schema ledgerly_migration_private;
    create table ledgerly_migration_private.user_mapping(source_user_id uuid primary key,neon_user_id uuid not null unique);
    grant usage on schema public to authenticated,anonymous;
    grant usage on schema auth to authenticated,anonymous;`);
  await db.exec(readFileSync('tools/neon/review-oauth.sql','utf8'));
  await db.exec(readFileSync('tools/neon/review-business-access.sql','utf8'));
  await db.exec(readFileSync('tools/neon/review-staff-invites.sql','utf8'));
  await db.exec(readFileSync('tools/neon/review-business-pilot.sql','utf8'));
  const one=async (q,params=[]) => (await db.query(q,params)).rows[0];
  const users=Object.fromEntries(['owner','cashier','manager','accountant','custom','disabled','unmapped','wrong-subject','unverified','other','pending'].map((k,i)=>[k,'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')]));
  for(const [role,id] of Object.entries(users)){
    await db.query('insert into neon_auth."user"(id,email,name,"emailVerified") values($1,$2,$3,$4)',[id,role+'@example.test',role,role!=='unverified']);
    await db.query('insert into neon_auth.account values($1,$2,$3)',[id,'google','subject-'+role]);
    if(role==='unmapped') continue;
    await db.query('insert into ledgerly_migration_private.user_mapping values($1,$1)',[id]);
    await db.query("insert into ledgerly_migration_private.google_subjects values($1,encode(sha256(convert_to($2,'UTF8')),'hex'))",[id,role==='wrong-subject'?'different-subject':'subject-'+role]);
  }
  await db.exec(`set request.jwt.claim.sub = '${users.owner}'`);
  const biz=(await one("select public.create_business_with_defaults('Fixture one','retail','NPR') id")).id;
  await db.exec(`set request.jwt.claim.sub = '${users.other}'`);
  await one("select public.create_business_with_defaults('Fixture unrelated','retail','NPR') id");
  const custom=(await one("insert into public.roles(business_id,key,name) values($1,'stock','Stock only') returning id",[biz])).id;
  await db.query("insert into public.role_permissions values($1,'inventory:read')",[custom]);
  for(const role of ['cashier','manager','accountant','custom','disabled','unmapped','wrong-subject','unverified']){
    const roleId=role==='custom'?custom:(await one("select id from public.roles where business_id is null and key=$1",[['manager','accountant'].includes(role)?role:'cashier'])).id;
    await db.query("insert into public.business_members(business_id,user_id,invited_email,role_id,status) values($1,$2,$3,$4,$5)",[biz,users[role],role+'@example.test',roleId,role==='disabled'?'disabled':'active']);
  }
  const access=async role=>{
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${users[role]}'`);
    return (await one('select public.review_business_access() result')).result.workspaces;
  };
  for(const role of ['owner','cashier','manager','accountant','custom','other']){
    const data=await access(role); assert.equal(data.length,1); assert.equal(data[0].role,role==='other'?'owner':role);
    assert.equal(data[0].permissions.includes('staff:manage'),role==='owner'||role==='other');
    assert.equal(data[0].permissions.includes('profits:view'),['owner','manager','accountant','other'].includes(role));
    if(role==='cashier') assert.ok(data[0].permissions.includes('sales:write')&&!data[0].permissions.includes('accounts:read'));
    if(role==='custom') assert.deepEqual(data[0].permissions,['inventory:read']);
  }
  assert.deepEqual(await access('disabled'),[]);
  await db.exec("reset role");
  const cashierRole=(await one("select id from public.roles where business_id is null and key='cashier'")).id;
  for(const role of ['pending','unmapped','wrong-subject','unverified']) {
    // Pending invitations in a separate workspace, including attempts by unreconciled identities.
    const pendingBiz=(await one("select id from public.businesses where owner_id=$1",[users.other])).id;
    await db.query("insert into public.business_members(business_id,invited_email,role_id,status) values($1,$2,$3,'invited')",[pendingBiz,role+'@example.test',cashierRole]);
  }
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${users.pending}'`);
  assert.equal((await one("select public.review_accept_migrated_staff_invites() n")).n,1);
  assert.equal((await one("select public.review_accept_migrated_staff_invites() n")).n,0);
  assert.equal((await access('pending'))[0].role,'cashier');
  for(const role of ['disabled','unmapped','wrong-subject','unverified']){
    await db.exec(`set request.jwt.claim.sub = '${users[role]}'`);
    if(role==='disabled') assert.equal((await one("select public.review_accept_migrated_staff_invites() n")).n,0);
    else await assert.rejects(one("select public.review_accept_migrated_staff_invites()"),/Verified migrated Google identity required/);
  }
  console.log('PASS Neon migrated staff invitation acceptance: verified subject/email, idempotent, disabled and unverified denial.');

  for(const role of ['unmapped','wrong-subject','unverified']) await assert.rejects(access(role),/Verified migrated Google identity required/);
  await db.exec("reset role; set role anonymous; set request.jwt.claim.sub = ''");
  await assert.rejects(one('select public.review_business_access()'),/permission denied/);
  await assert.rejects(one('select public.review_accept_migrated_staff_invites()'),/permission denied/);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(one('select * from public.products'),/permission denied/);
  await assert.rejects(one('select public.sync_pos_sale(null,null,null)'),/permission denied/);
  await assert.rejects(one('select public.create_party_followup(null,null)'),/permission denied/);
  await assert.rejects(one('select public.sync_business_write(null,null,null,null)'),/permission denied/);
  await assert.rejects(one('select public.set_party_reminder_consent(null,null,null,null)'),/permission denied/);
  await assert.rejects(one('select public.claim_external_reminders(null,null,null)'),/permission denied/);
  await assert.rejects(one('select public.read_external_reminder_claim(null,null)'),/permission denied/);
  await assert.rejects(one('select * from ledgerly_migration_private.google_subjects'),/permission denied/);
  // Independently enabled synthetic workspace; no access without explicit allowlisting.
  await db.exec(`set request.jwt.claim.sub = '${users.owner}'`);
  assert.deepEqual((await one("select review_pilot_workspaces() result")).result,[]);
  await assert.rejects(one("select review_pilot_summary($1)",[biz]),/Pilot access denied/);
  await db.exec("reset role");
  await db.query("insert into ledgerly_migration_private.business_pilot_allowlist values($1)",[biz]);
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${users.owner}'`);
  assert.equal((await one("select review_pilot_workspaces() result")).result[0].id,biz);
  assert.equal((await one("select review_pilot_summary($1) result",[biz])).result.sales_minor,"0");
  const request="11111111-2222-4333-8444-555555555555";
  const expense=JSON.stringify({business_id:biz,title:"Synthetic pilot expense",amount_minor:100,payment_method:"cash"});
  const doc=(await one("select review_pilot_post($1,$2,'expense',$3::jsonb) id",[biz,request,expense])).id;
  assert.equal((await one("select review_pilot_post($1,$2,'expense',$3::jsonb) id",[biz,request,expense])).id,doc);
  await assert.rejects(one("select review_pilot_post($1,$2,'expense',$3::jsonb)",[biz,request,JSON.stringify({...JSON.parse(expense),amount_minor:200})]),/payload changed/);
  await db.exec("reset role");
  const product=(await one("insert into public.products(business_id,name,current_stock,selling_price_minor,purchase_price_minor,tax_rate_bps) values($1,'Synthetic stock',5,1000,500,0) returning id",[biz])).id;
  const party=(await one("insert into public.parties(business_id,name,type) values($1,'Synthetic party','both') returning id",[biz])).id;
  const account=(await one("insert into public.business_accounts(business_id,name,account_type) values($1,'Synthetic cash','cash') returning id",[biz])).id;
  const pos=JSON.stringify({party_id:party,account_id:null,paid_minor:0,payment_method:'credit',due_date:null,items:[{product_id:product,item_name:'Synthetic stock',quantity:1,unit_price_minor:1000,discount_minor:0,tax_rate_bps:0}]});
  const purchase=JSON.stringify({business_id:biz,party_id:party,items:[{product_id:product,item_name:'Synthetic stock',quantity:2,unit_cost_minor:500,discount_minor:0,tax_rate_bps:0}],discount_minor:0,paid_minor:0,payment_method:'credit',account_id:null});
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${users.owner}'`);
  for(const [kind,payload,id] of [['pos',pos,'21111111-2222-4333-8444-555555555555'],['purchase',purchase,'31111111-2222-4333-8444-555555555555']]){
    const first=(await one("select review_pilot_post($1,$2,$3,$4::jsonb) id",[biz,id,kind,payload])).id;
    assert.equal((await one("select review_pilot_post($1,$2,$3,$4::jsonb) id",[biz,id,kind,payload])).id,first);
  }
  assert.equal((await one("select review_pilot_summary($1) result",[biz])).result.sales_minor,"1000");
  const sale=JSON.stringify({business_id:biz,party_id:party,sale_type:"invoice",items:JSON.parse(pos).items,discount_minor:0,paid_minor:0,payment_method:"credit",account_id:null});
  const saleId=(await one("select review_pilot_post($1,$2,'sale',$3::jsonb) id",[biz,'41111111-2222-4333-8444-555555555555',sale])).id;
  assert.equal((await one("select review_pilot_post($1,$2,'sale',$3::jsonb) id",[biz,'41111111-2222-4333-8444-555555555555',sale])).id,saleId);
  const payment=JSON.stringify({business_id:biz,party_id:party,account_id:account,sale_id:saleId,direction:"in",amount_minor:100,payment_method:"cash"});
  const payId=(await one("select review_pilot_post($1,$2,'payment',$3::jsonb) id",[biz,'51111111-2222-4333-8444-555555555555',payment])).id;
  assert.equal((await one("select review_pilot_post($1,$2,'payment',$3::jsonb) id",[biz,'51111111-2222-4333-8444-555555555555',payment])).id,payId);
  const stock=JSON.stringify({business_id:biz,product_id:product,direction:"in",quantity:1});
  const stockKey='61111111-2222-4333-8444-555555555555';
  assert.equal((await one("select review_pilot_post($1,$2,'stock',$3::jsonb) id",[biz,stockKey,stock])).id,stockKey);
  assert.equal((await one("select review_pilot_post($1,$2,'stock',$3::jsonb) id",[biz,stockKey,stock])).id,stockKey);
  const cash=JSON.stringify({business_id:biz,account_id:account,tx_type:"inflow",amount_minor:200});
  const cashKey='71111111-2222-4333-8444-555555555555';
  const cashId=(await one("select review_pilot_post($1,$2,'cash',$3::jsonb) id",[biz,cashKey,cash])).id;
  assert.equal((await one("select review_pilot_post($1,$2,'cash',$3::jsonb) id",[biz,cashKey,cash])).id,cashId);
  await db.exec("reset role");
  assert.equal(Number((await one("select current_stock from public.products where id=$1",[product])).current_stock),6);
  assert.equal(Number((await one("select current_balance_minor from public.business_accounts where id=$1",[account])).current_balance_minor),300);
  assert.equal(Number((await one("select due_minor from public.sales where id=$1",[saleId])).due_minor),900);
  await db.exec("set role authenticated");
  for(const role of ['other','disabled','wrong-subject','unverified','unmapped','custom','cashier']){
    await db.exec(`set request.jwt.claim.sub = '${users[role]}'`);
    await assert.rejects(one("select review_pilot_post($1,$2,'expense',$3::jsonb)",[biz,request,expense]),/Pilot access denied|Forbidden/);
  }
  await db.exec("reset role; set role anonymous; set request.jwt.claim.sub = ''");
  await assert.rejects(one("select review_pilot_workspaces()"),/permission denied/);
  await assert.rejects(one("select review_pilot_post(null,null,null,null)"),/permission denied/);
  await db.exec("reset role");
  const gate=(await one(readFileSync('tools/neon/production-preflight.sql','utf8')));
  assert.deepEqual(gate.missing_tables,[]);
  assert.deepEqual(gate.missing_functions,[]);
  for (const key of ['auth_schema_present','required_tables_present','required_functions_present','all_public_tables_rls','no_direct_table_grants','identity_mapping_present','latest_queue_schema_present']) assert.equal(gate[key],true,key);
  await db.exec("grant select on public.businesses to authenticated");
  assert.equal((await one(readFileSync('tools/neon/production-preflight.sql','utf8'))).no_direct_table_grants,false);
  await db.exec("revoke select on public.businesses from authenticated");
  console.log("PASS read-only production preflight and direct grant detection");
  console.log("PASS Neon pilot: explicit allowlist, verified identity, active role, native retry-safe POS/purchase/expense/sale/payment/stock/cash and direct table denial");
  console.log('PASS Neon checkpoint: owner, manager, cashier, accountant, custom, disabled, unmapped, wrong subject, unverified, unrelated tenant and anonymous denial; no base grants.');
} finally {await db.close()}
