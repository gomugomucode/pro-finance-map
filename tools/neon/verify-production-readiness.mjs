import pg from 'pg';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function verifyReadiness(row, authUsers, expectedUsers) {
  const gates = ['auth_schema_present','required_tables_present','required_functions_present','all_public_tables_rls','no_direct_table_grants','identity_mapping_present','latest_queue_schema_present'];
  const blockers = gates.filter(gate=>row?.[gate]!==true);
  if (!Number.isSafeInteger(authUsers) || !Number.isSafeInteger(expectedUsers) ||
      expectedUsers<1 || authUsers!==expectedUsers) blockers.push('auth_user_count_mismatch');
  return {readyForFurtherVerification:blockers.length===0,blockers};
}
export async function run(env=process.env) {
  const raw=env.NEON_PREFLIGHT_DATABASE_URL, expectedHost=env.NEON_PREFLIGHT_EXPECTED_HOST;
  const expectedUsers=Number(env.NEON_PREFLIGHT_EXPECTED_AUTH_USERS);
  if (!raw || !expectedHost || !Number.isSafeInteger(expectedUsers) || expectedUsers<1) throw Error('Missing preflight configuration');
  const url=new URL(raw);
  if (!['postgres:','postgresql:'].includes(url.protocol) || url.hostname!==expectedHost ||
      !/^[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(expectedHost) ||
      url.searchParams.get('sslmode')!=='verify-full') throw Error('Preflight connection not verified');
  for(const key of url.searchParams.keys()) if(key!=='sslmode') throw Error('Unsupported preflight connection option');
  const client=new pg.Client({connectionString:raw,connectionTimeoutMillis:10000,statement_timeout:15000});
  await client.connect();
  try {
    await client.query('begin isolation level repeatable read read only');
    const {rows:[row]}=await client.query(readFileSync(new URL('./production-preflight.sql',import.meta.url),'utf8'));
    const {rows:[{count}]}=await client.query('select count(*)::int count from neon_auth."user"');
    return verifyReadiness(row,count,expectedUsers);
  } finally {
    try { await client.query('rollback'); } finally { await client.end(); }
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const result=await run();
    console.log(result);
    if(!result.readyForFurtherVerification) process.exitCode=1;
  } catch { console.error('Read-only Neon preflight failed. No cutover authorized.'); process.exitCode=1; }
}
