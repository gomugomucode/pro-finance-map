import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  deviceScope,
  indexedCheckpointStore as store,
  saveIndexedCheckpoint,
  restoreIndexedCheckpoint,
  removeIndexedCheckpoint,
} from "./indexed-recovery";
import { businessWriteInput, readBusinessWrite, storeBusinessWrite } from "./business-write-sync";
import { readPendingPos, storePendingPos } from "./pos-sync";
import type { RecoveryKind } from "./offline-recovery";

const user = "00000000-0000-4000-8000-000000000001";
const business = "00000000-0000-4000-8000-000000000002";
const other = "00000000-0000-4000-8000-000000000003";
const pass = "isolated fixture passphrase";
function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
  };
}
const kinds: RecoveryKind[] = [
  "pos",
  "purchase",
  "expense",
  "sale",
  "payment",
  "stock",
  "transfer",
  "cash",
];
describe("IndexedDB encrypted offline recovery", () => {
  it("restores all eight scoped draft types and rejects altered permissions or an existing draft", async () => {
    const source = storage();
    const fixtures = [
      {
        kind: "purchase",
        payload: { items: [{ item_name: "Synthetic", quantity: 1, unit_cost_minor: 100 }] },
      },
      { kind: "expense", payload: { title: "Private synthetic expense", amount_minor: 100 } },
      {
        kind: "sale",
        payload: { items: [{ item_name: "Synthetic", quantity: 1, unit_price_minor: 100 }] },
      },
      { kind: "payment", payload: { party_id: other, direction: "in", amount_minor: 100 } },
      { kind: "stock", payload: { product_id: other, direction: "in", quantity: 1 } },
      {
        kind: "transfer",
        payload: { from_account_id: user, to_account_id: other, amount_minor: 100 },
      },
      { kind: "cash", payload: { account_id: other, tx_type: "inflow", amount_minor: 100 } },
    ].map((entry) =>
      businessWriteInput.parse({
        ...entry,
        user_id: user,
        request_id: crypto.randomUUID(),
        payload: { ...entry.payload, business_id: business },
      }),
    );
    for (const fixture of fixtures) storeBusinessWrite(source, fixture);
    const pos = {
      business_id: business,
      user_id: user,
      request_id: crypto.randomUUID(),
      queued_at: new Date().toISOString(),
      attempted: true,
      payload: {
        party_id: null,
        account_id: other,
        paid_minor: 100,
        payment_method: "cash" as const,
        due_date: null,
        items: [
          {
            product_id: other,
            item_name: "Synthetic",
            quantity: 1,
            unit_price_minor: 100,
            discount_minor: 0 as const,
            tax_rate_bps: 0,
          },
        ],
      },
    };
    storePendingPos(source, pos);
    await saveIndexedCheckpoint(store, source, user, business, kinds, pass, false);
    const raw = await store.read(deviceScope(user, business));
    expect(raw).not.toContain("Private synthetic expense");
    expect(raw).not.toContain(user);
    const target = storage();
    await expect(
      restoreIndexedCheckpoint(store, target, user, business, ["pos"], pass),
    ).rejects.toThrow(/Current role/);
    expect(target.length).toBe(0);
    await expect(
      restoreIndexedCheckpoint(store, target, user, business, kinds, pass, () => false),
    ).rejects.toThrow(/Workspace/);
    expect(target.length).toBe(0);
    expect(await restoreIndexedCheckpoint(store, target, user, business, kinds, pass)).toBe(8);
    expect(readPendingPos(target, user, business)).toEqual(pos);
    for (const fixture of fixtures)
      expect(readBusinessWrite(target, user, business, fixture.kind)).toEqual(fixture);
    await expect(
      restoreIndexedCheckpoint(store, target, user, business, kinds, pass),
    ).rejects.toThrow(/Existing pending/);
    expect(target.length).toBe(8);
    await removeIndexedCheckpoint(store, user, business);
    expect(await store.read(deviceScope(user, business))).toBeNull();
  });
  it("allows only one concurrent compare-and-set and never loses a replacement", async () => {
    const key = deviceScope(user, other);
    const results = await Promise.all([
      store.compareAndSet(key, null, "first"),
      store.compareAndSet(key, null, "second"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = await store.read(key);
    expect(winner).toBe(results[0] ? "first" : "second");
    expect(await store.compareAndSet(key, "stale", null)).toBe(false);
    expect(await store.read(key)).toBe(winner);
    expect(await store.compareAndSet(key, winner, null)).toBe(true);
  });
});
