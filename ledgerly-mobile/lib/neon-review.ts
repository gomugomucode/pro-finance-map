import type { Database } from './database.types';

type Table = 'profiles' | 'accounts' | 'categories' | 'currencies' | 'transactions' | 'merchants';
type Row<T extends Table> = Database['public']['Tables'][T]['Row'];
const ALLOWED_TABLES = new Set<string>(['profiles','accounts','categories','currencies','transactions','merchants']);

/** Native review data transport. Requires a fresh Neon Auth JWT provided by the
 * eventual native login flow; never use Supabase sessions or a DB password here.
 * No persistent token storage, anonymous fallback, writes or production switch. */
export function createNeonReviewReader(options: { enabled: boolean; url?: string; getToken: () => Promise<string | null>; fetcher?: typeof fetch }) {
  if (!options.enabled) throw new Error('Neon review is disabled');
  const base = new URL(options.url ?? '');
  if (base.protocol !== 'https:' || !/\.apirest\..*\.aws\.neon\.tech$/.test(base.hostname) || !/^\/[\w-]+\/rest\/v1\/?$/.test(base.pathname) || base.username || base.password || base.search || base.hash || base.port) throw new Error('Invalid Neon review Data API URL');
  const request = options.fetcher ?? fetch;
  async function requireToken() {
    const token = await options.getToken();
    if (!token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error('Neon session required');
    return token;
  }
  return {
  async verifyGoogleIdentity(): Promise<boolean> {
    const token = await requireToken();
    const url = base.toString().replace(/\/$/,'') + '/rpc/review_google_identity_verified';
    const response = await request(url, {method:'POST', headers:{Authorization:`Bearer ${token}`,Accept:'application/json','Content-Type':'application/json'},body:'{}',redirect:'error'});
    if (!response.ok) throw new Error(`Neon identity verification rejected (${response.status})`);
    const verified: unknown = await response.json();
    if (typeof verified !== 'boolean') throw new Error('Unexpected Neon verification response');
    return verified;
  },
  async read<T extends Table>(table: T, limit = 50): Promise<Row<T>[]> {
    if (!ALLOWED_TABLES.has(table) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid Neon review request');
    const token = await requireToken();
    const url = new URL(base.toString().replace(/\/$/,'') + '/' + table);
    url.searchParams.set('select','*'); url.searchParams.set('limit',String(limit));
    const response = await request(url.toString(), {method:'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error'});
    if (!response.ok) throw new Error(`Neon review read rejected (${response.status})`);
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error('Unexpected Neon Data API response');
    return rows as Row<T>[];
  }};
}
