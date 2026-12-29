import { shareToken, statementSnapshot } from "./statement-share";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Content-Type": "application/json",
};
const unavailable = () =>
  new Response(JSON.stringify({ error: "Statement unavailable" }), { status: 404, headers });

export async function readSharedStatement(request: Request): Promise<Response> {
  try {
    // A valid JSON body containing only a 64-character token is less than 128 bytes.
    if (!request.headers.get("content-type")?.startsWith("application/json")) return unavailable();
    const reader = request.body?.getReader();
    if (!reader) return unavailable();
    let size = 0;
    const decoder = new TextDecoder();
    let body = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256) {
        await reader.cancel();
        return unavailable();
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    const token = shareToken.safeParse(JSON.parse(body)?.token);
    if (!token.success) return unavailable();
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return unavailable();
    const response = await fetch(new URL("/rest/v1/rpc/read_party_statement_share", url), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        ...(key.startsWith("sb_publishable_") ? {} : { Authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify({ _token: token.data }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return unavailable();
    const snapshot = statementSnapshot.safeParse(await response.json());
    if (!snapshot.success) return unavailable();
    return new Response(JSON.stringify(snapshot.data), { headers });
  } catch {
    return unavailable();
  }
}
