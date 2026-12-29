import { describe, expect, it, vi, afterEach } from "vitest";
import { exactMinor, statementSnapshot } from "./statement-share";
import { readSharedStatement } from "./statement-share.server";

const snapshot = {
  business: "Demo Shop",
  party: "Example Customer",
  currency: "NPR",
  generated_at: "2026-12-29T12:00:00+00:00",
  balance_minor: "-9007199254740993",
  entries: [
    {
      date: "2026-12-28T12:00:00+00:00",
      type: "purchase",
      debit_minor: "0",
      credit_minor: "9007199254740993",
    },
  ],
};
const request = (body: unknown) =>
  new Request("https://example.test/api/ledger-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("statement sharing", () => {
  it("formats exact bigint amounts and rejects invalid snapshots", () => {
    expect(exactMinor("-9007199254740993", "NPR")).toBe("-NPR 9,00,71,99,25,47,409.93");
    expect(statementSnapshot.safeParse(snapshot).success).toBe(true);
    expect(
      statementSnapshot.safeParse({ ...snapshot, entries: Array(501).fill(snapshot.entries[0]) })
        .success,
    ).toBe(false);
  });
  it("rejects malformed or oversized tokens without contacting the backend", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await readSharedStatement(request({ token: "invalid" }))).status).toBe(404);
    expect((await readSharedStatement(request({ token: "a".repeat(300) }))).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("posts only the token to the RPC, strips unknown fields and disallows caching", async () => {
    vi.stubEnv("SUPABASE_URL", "https://database.example.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const fetch = vi.fn().mockResolvedValue(Response.json({ ...snapshot, phone: "private" }));
    vi.stubGlobal("fetch", fetch);
    const result = await readSharedStatement(request({ token: "a".repeat(64) }));
    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toContain("no-store");
    expect(result.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(await result.json()).toEqual(snapshot);
    expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify({ _token: "a".repeat(64) }));
    expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
  it("returns the same inaccessible response for invalid, expired and backend errors", async () => {
    vi.stubEnv("SUPABASE_URL", "https://database.example.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(null))
        .mockRejectedValueOnce(new Error("backend")),
    );
    const a = await readSharedStatement(request({ token: "a".repeat(64) }));
    const b = await readSharedStatement(request({ token: "b".repeat(64) }));
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(await a.text()).toBe(await b.text());
  });
});
