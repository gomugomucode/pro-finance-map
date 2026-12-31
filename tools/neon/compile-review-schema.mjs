/** Compile the canonical migrations for an isolated Neon review database.
 * Intentionally NOT a production migration: no client grants, no Supabase
 * storage emulation, no managed-auth triggers. Existing source migrations stay unchanged.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = resolve('ledgerly-web/supabase/migrations');
const sources = readdirSync(dir).filter(n => n.endsWith('.sql')).sort();
export function compileReviewSchema() {
  const out = [];
  for (const name of sources) {
    let sql = readFileSync(resolve(dir, name), 'utf8');
    if (name.includes('staff_sensitive_access')) sql = sql.replace(/-- BEGIN SUPABASE VERIFIED INVITE ACCEPTANCE[\s\S]*?-- END SUPABASE VERIFIED INVITE ACCEPTANCE/, '-- Staff invitation acceptance requires verified managed auth identity reconciliation; disabled in the isolated Neon review.');
    sql = sql.replaceAll('auth.users', 'neon_auth."user"');
    sql = sql.replace(/coalesce\(new\.raw_user_meta_data->>'display_name', split_part\(new\.email,'@',1\)\)/g, "coalesce(nullif(new.name,''), split_part(new.email,'@',1))");
    sql = sql.replace(/drop trigger if exists on_auth_user_created on neon_auth\."user";\s*create trigger on_auth_user_created\s*after insert on neon_auth\."user"\s*for each row execute function public\.handle_new_user\(\);/i, '-- Managed auth table triggers are not supported; bootstrap is a separate release gate.');
    if (name.includes('receipt_document_vault')) sql = sql.replace(/insert into storage\.buckets[\s\S]*?-- 6\. Audit Trigger/, '-- Native object storage is a separate release gate.\n-- 6. Audit Trigger');
    if (name.includes('storage_hardening')) sql = '-- Native object storage hardening is a separate release gate.\n';
    if (name.includes('business_security_consolidation')) sql = sql.replace(/create policy "business receipt access" on storage\.objects[\s\S]*?\);\s*\n\s*-- Owner identity/, '-- Native storage authorization is a separate release gate.\n\n-- Owner identity');
    // Supabase's hosted role names and migration owner do not exist on Neon.
    // Keep the hardening revocations, applying default ACLs to the actual review owner.
    if (name.includes('hosted_default_grant_hardening')) {
      sql = sql.replace(/\banon\b/g, 'anonymous').replace(/alter default privileges for role postgres/gi, 'alter default privileges');
    }
    // The review branch is not exposed to app clients while security is evaluated.
    sql = sql.replace(/^\s*grant\s+[^\n;]+;\s*$/gim, '');
    sql = sql.replace(/^\s*execute format\('grant [^\n]+\n/gim, '');
    sql = sql.replace(/from public, anon, authenticated/gi, 'from public, authenticated');
    if (/\bauth\.users\b|\bstorage\.(?:objects|buckets)|\bto service_role\b|\bto anon\b/i.test(sql)) throw new Error(`Remaining unsupported dependency in ${name}`);
    out.push({ name, sql });
  }
  return out;
}
if (process.argv.includes('--json')) console.log(JSON.stringify(compileReviewSchema()));

/** Split trusted, version-controlled PostgreSQL migrations, respecting strings,
 * quoted identifiers, dollar-quoted PL/pgSQL bodies and nested comments. */
export function splitSql(sql) {
  const out=[]; let start=0, i=0;
  while (i<sql.length) {
    if(sql.startsWith('--',i)){const j=sql.indexOf('\n',i+2);i=j<0?sql.length:j+1;continue;}
    if(sql.startsWith('/*',i)){let depth=1;i+=2;while(i<sql.length&&depth){if(sql.startsWith('/*',i)){depth++;i+=2;}else if(sql.startsWith('*/',i)){depth--;i+=2;}else i++;}if(depth)throw Error('Unclosed comment');continue;}
    if(sql[i]==="'"||sql[i]==='"'){const quote=sql[i++];let closed=false;while(i<sql.length){if(sql[i++]===quote){if(sql[i]===quote){i++;continue;}closed=true;break;}}if(!closed)throw Error('Unclosed quoted string');continue;}
    if(sql[i]==='$'){const m=sql.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);if(m){const end=sql.indexOf(m[0],i+m[0].length);if(end<0)throw Error('Unclosed dollar quote');i=end+m[0].length;continue;}}
    if(sql[i]===';'){const statement=sql.slice(start,i+1).trim();if(statement)out.push(statement);start=i+1;}
    i++;
  }
  const rest=sql.slice(start).replace(/--[^\n]*/g,'').trim();if(rest)throw Error('Unterminated migration statement');
  return out;
}
if(process.argv.includes('--statements')) console.log(JSON.stringify(compileReviewSchema().map(({name,sql})=>({name,statements:splitSql(sql)}))));
