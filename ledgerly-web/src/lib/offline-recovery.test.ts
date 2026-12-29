import { it, expect, describe } from "vitest";
import {
  exportRecovery,
  decryptRecovery,
  restoreRecovery,
  type RecoveryKind,
} from "./offline-recovery";
import { storeBusinessWrite, readBusinessWrite, businessWriteInput } from "./business-write-sync";
const user = "00000000-0000-4000-8000-000000000001",
  business = "00000000-0000-4000-8000-000000000002";
const pass = "disposable recovery phrase",
  allowed: RecoveryKind[] = ["pos", "purchase", "expense"];
function storage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => {
      m.delete(k);
    },
  };
}
const write = businessWriteInput.parse({
  kind: "expense",
  user_id: user,
  request_id: user,
  payload: {
    business_id: business,
    title: "Private test title",
    amount_minor: 12500,
    payment_method: "cash",
  },
});
describe("encrypted pending recovery", () => {
  it("encrypts pending payload and restores exact idempotency identity", async () => {
    const source = storage(),
      target = storage();
    storeBusinessWrite(source, write);
    const raw = await exportRecovery(source, user, business, allowed, pass);
    expect(raw).not.toContain("Private test title");
    expect(raw).not.toContain(user);
    const data = await decryptRecovery(raw, user, business, allowed, pass);
    expect(restoreRecovery(target, data, user, business, allowed)).toBe(1);
    expect(readBusinessWrite(target, user, business, "expense")).toEqual(write);
    expect(() => restoreRecovery(target, data, user, business, allowed)).toThrow(
      /Existing pending/,
    );
  });
  it("rejects wrong passphrase, corrupted cipher, wrong actor and revoked role", async () => {
    const source = storage();
    storeBusinessWrite(source, write);
    const raw = await exportRecovery(source, user, business, allowed, pass);
    await expect(
      decryptRecovery(raw, user, business, allowed, "incorrect password"),
    ).rejects.toThrow();
    const tampered = JSON.parse(raw);
    tampered.cipher = (tampered.cipher[0] === "A" ? "B" : "A") + tampered.cipher.slice(1);
    await expect(
      decryptRecovery(JSON.stringify(tampered), user, business, allowed, pass),
    ).rejects.toThrow();
    await expect(decryptRecovery(raw, business, business, allowed, pass)).rejects.toThrow(
      /different account/,
    );
    await expect(decryptRecovery(raw, user, business, ["pos"], pass)).rejects.toThrow(
      /Current role/,
    );
  });
});

it("recovers queued sales and payments without weakening role or timestamp validation", async () => {
  const source = storage(),
    target = storage();
  const sale = businessWriteInput.parse({
    kind: "sale",
    user_id: user,
    request_id: user,
    payload: {
      business_id: business,
      items: [{ item_name: "Test", quantity: 1, unit_price_minor: 100 }],
    },
  });
  const payment = businessWriteInput.parse({
    kind: "payment",
    user_id: user,
    request_id: business,
    payload: { business_id: business, party_id: user, direction: "in", amount_minor: 100 },
  });
  const kinds: RecoveryKind[] = ["sale", "payment"];
  storeBusinessWrite(source, sale);
  storeBusinessWrite(source, payment);
  const raw = await exportRecovery(source, user, business, kinds, pass);
  await expect(decryptRecovery(raw, user, business, ["sale"], pass)).rejects.toThrow(
    /Current role/,
  );
  const data = await decryptRecovery(raw, user, business, kinds, pass);
  expect(restoreRecovery(target, data, user, business, kinds)).toBe(2);
  expect(readBusinessWrite(target, user, business, "sale")).toEqual(sale);
  expect(readBusinessWrite(target, user, business, "payment")).toEqual(payment);
  expect(
    businessWriteInput.safeParse({
      ...payment,
      payload: { ...payment.payload, paid_at: "2026-12-01" },
    }).success,
  ).toBe(false);
});

it("recovers stock, transfer and cash slots; rejects unsafe supplied costs and timestamps", async () => {
  const source = storage(),
    target = storage();
  const stock = {
    kind: "stock",
    user_id: user,
    request_id: user,
    payload: { business_id: business, product_id: user, direction: "in", quantity: 2 },
  };
  const transfer = {
    kind: "transfer",
    user_id: user,
    request_id: business,
    payload: {
      business_id: business,
      from_account_id: user,
      to_account_id: business,
      amount_minor: 200,
    },
  };
  const cash = {
    kind: "cash",
    user_id: user,
    request_id: user,
    payload: { business_id: business, account_id: user, tx_type: "inflow", amount_minor: 100 },
  };
  for (const w of [stock, transfer, cash]) storeBusinessWrite(source, businessWriteInput.parse(w));
  const kinds: RecoveryKind[] = ["stock", "transfer", "cash"];
  const encrypted = await exportRecovery(source, user, business, kinds, pass);
  const data = await decryptRecovery(encrypted, user, business, kinds, pass);
  expect(restoreRecovery(target, data, user, business, kinds)).toBe(3);
  expect(readBusinessWrite(target, user, business, "cash")).toEqual(cash);
  await expect(decryptRecovery(encrypted, user, business, ["stock"], pass)).rejects.toThrow(
    /Current role/,
  );
  expect(
    businessWriteInput.safeParse({ ...stock, payload: { ...stock.payload, unit_cost_minor: 0 } })
      .success,
  ).toBe(false);
  expect(
    businessWriteInput.safeParse({
      ...transfer,
      payload: { ...transfer.payload, occurred_at: "2026-01-01" },
    }).success,
  ).toBe(false);
});
