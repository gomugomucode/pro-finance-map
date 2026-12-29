import pg from "pg";
import { pathToFileURL } from "node:url";

// Read-only cutover gate. Never return raw subjects, email, UUIDs or hashes to logs.
// Users without a verified Google identity need a separately approved migration path.
export function planIdentityMapping(source, target) {
  const valid = r => Boolean(r.user_key && r.subject_key && r.email_key && r.verified === true);
  const count = (rows, key, value) => rows.filter(r => r[key] === value).length;
  const unique = (rows, r) => count(rows, "user_key", r.user_key) === 1 &&
    count(rows, "subject_key", r.subject_key) === 1 &&
    count(rows, "email_key", r.email_key) === 1;
  const sourceUsers = new Set(source.map(r => r.user_key)).size;
  const targetUsers = new Set(target.map(r => r.user_key)).size;
  const mapped = new Set();
  let matched = 0, sourceIneligible = 0, missingTarget = 0, ambiguous = 0, emailMismatch = 0;
  for (const r of source) {
    if (!valid(r)) { sourceIneligible++; continue; }
    if (!unique(source, r)) { ambiguous++; continue; }
    const candidates = target.filter(t => t.subject_key === r.subject_key);
    if (!candidates.length) { missingTarget++; continue; }
    if (candidates.length !== 1 || !unique(target, candidates[0]) || mapped.has(candidates[0].user_key)) {
      ambiguous++; continue;
    }
    const t = candidates[0];
    if (!valid(t) || t.email_key !== r.email_key) { emailMismatch++; continue; }
    mapped.add(t.user_key);
    matched++;
  }
  const unmatchedTarget = targetUsers - mapped.size;
  return {sourceUsers, targetUsers, matched, sourceIneligible, missingTarget, ambiguous, emailMismatch,
    unmatchedTarget, ready: sourceUsers > 0 && matched === sourceUsers && matched === targetUsers &&
      !sourceIneligible && !missingTarget && !ambiguous && !emailMismatch && !unmatchedTarget};
}

const hash = expression => `encode(sha256(convert_to(${expression}, 'UTF8')), 'hex')`;
export const SOURCE_QUERY = `select ${hash("u.id::text")} user_key,
 ${hash("nullif(i.identity_data->>'sub','')")} subject_key,
 ${hash("lower(trim(nullif(u.email,'')))")} email_key,
 (u.email_confirmed_at is not null and coalesce(i.identity_data->>'email_verified','false') = 'true'
  and lower(trim(i.identity_data->>'email')) = lower(trim(u.email))) verified
 from auth.users u left join auth.identities i on i.user_id=u.id and i.provider='google'`;
export const TARGET_QUERY = `select ${hash("u.id::text")} user_key,
 ${hash('nullif(a."accountId",\'\')')} subject_key,
 ${hash("lower(trim(nullif(u.email,'')))")} email_key,
 u."emailVerified" verified
 from neon_auth."user" u left join neon_auth.account a on a."userId"=u.id and a."providerId"='google'`;

async function read(url, query) {
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || parsed.searchParams.get("sslmode") !== "verify-full")
    throw Error("Verified TLS required");
  const client = new pg.Client({connectionString:url, connectionTimeoutMillis:10000, statement_timeout:30000});
  await client.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    return (await client.query(query)).rows;
  } finally { await client.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const plan = planIdentityMapping(await read(process.env.SOURCE_DATABASE_URL, SOURCE_QUERY),
      await read(process.env.TARGET_DATABASE_URL, TARGET_QUERY));
    console.log(JSON.stringify(plan));
    if (!plan.ready) process.exitCode = 1;
  } catch {
    console.error("Identity gate failed. Check read-only access, schema and verified TLS.");
    process.exitCode = 1;
  }
}
