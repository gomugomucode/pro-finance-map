// Explicit staging-only operator tool, not a deployed cron trigger.
import pg from 'pg';
import { pathToFileURL } from 'node:url';
export function workerConfig(env) {
  if (env.RECURRING_WORKER_ENABLED !== 'true') return null;
  const { RECURRING_WORKER_DATABASE_URL: raw, RECURRING_WORKER_EXPECTED_HOST: host } = env;
  if (env.RECURRING_WORKER_STAGE !== 'review' || !raw || !host) throw Error('Review worker configuration required');
  const u = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || u.hostname !== host ||
    !/^[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(host) ||
    u.searchParams.get('sslmode') !== 'verify-full' || !u.username || !u.password)
    throw Error('Invalid review worker database connection');
  // Accept no ambiguous TLS overrides.
  for (const name of u.searchParams.keys()) if (name !== 'sslmode') throw Error('Unexpected worker connection option');
  return { connectionString:raw,connectionTimeoutMillis:10000,statement_timeout:15000 };
}
export async function runRecurringWorker(env=process.env, makeClient=cfg=>new pg.Client(cfg)) {
  const cfg=workerConfig(env);
  if (!cfg) return {enabled:false};
  const client=makeClient(cfg);
  await client.connect();
  try {
    const {rows:[{n}]}=await client.query('select khataflow_jobs.enqueue_due(50) n');
    const results={posted:0,skipped:0,deferred:0};
    for(let i=0;i<50;i++){
      const {rows:[{s}]}=await client.query('select khataflow_jobs.process_one() s');
      if(s==='empty') break;
      if(!Object.hasOwn(results,s)) throw Error('Unknown queue outcome');
      results[s]++;
    }
    return {enabled:true,enqueued:n,...results};
  } finally { await client.end(); }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try { console.log(await runRecurringWorker()); }
  catch { console.error('Recurring worker failed without exposing connection details.'); process.exitCode=1; }
}
