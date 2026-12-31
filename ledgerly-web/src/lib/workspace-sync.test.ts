import { expect, it } from "vitest";
import { syncWorkspace, pendingWorkspaceKinds } from "./workspace-sync";
import { storeBusinessWrite, businessWriteInput, readBusinessWrite } from "./business-write-sync";
import {
  saveDeviceCheckpoint,
  restoreDeviceCheckpoint,
  hasDeviceCheckpoint,
  removeDeviceCheckpoint,
} from "./device-recovery";
const user = "00000000-0000-4000-8000-000000000001",
  business = "00000000-0000-4000-8000-000000000002";
function storage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear() {
      m.clear();
    },
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    removeItem: (k) => {
      m.delete(k);
    },
  };
}
const expense = businessWriteInput.parse({
  kind: "expense",
  user_id: user,
  request_id: user,
  payload: {
    business_id: business,
    title: "Secret fixture",
    amount_minor: 100,
    payment_method: "cash",
  },
});
const cash = businessWriteInput.parse({
  kind: "cash",
  user_id: user,
  request_id: business,
  payload: { business_id: business, account_id: user, tx_type: "inflow", amount_minor: 100 },
});
it("stops on failure, clears only acknowledged records and preserves idempotency", async () => {
  const s = storage();
  storeBusinessWrite(s, expense);
  storeBusinessWrite(s, cash);
  const calls: string[] = [];
  const result = await syncWorkspace({
    storage: s,
    user,
    business,
    allowed: ["expense", "cash"],
    active: () => true,
    online: () => true,
    postPos: async () => ({ id: "pos" }),
    post: async (write) => {
      calls.push(write.request_id);
      if (write.kind === "cash") throw Error("network");
      return { id: "ok" };
    },
  });
  expect(result).toEqual({ confirmed: 1, blocked: "cash" });
  expect(calls).toEqual([user, business]);
  expect(readBusinessWrite(s, user, business, "expense")).toBeNull();
  expect(readBusinessWrite(s, user, business, "cash")).toEqual(cash);
});
it("does not post revoked kinds or clear a replaced slot; stops when workspace changes", async () => {
  const s = storage();
  storeBusinessWrite(s, expense);
  storeBusinessWrite(s, cash);
  expect(pendingWorkspaceKinds(s, user, business, ["cash"])).toEqual(["cash"]);
  let active = true;
  const replacement = businessWriteInput.parse({ ...expense, request_id: business });
  await syncWorkspace({
    storage: s,
    user,
    business,
    allowed: ["expense", "cash"],
    active: () => active,
    online: () => true,
    postPos: async () => ({ id: "pos" }),
    post: async () => {
      storeBusinessWrite(s, replacement);
      active = false;
      return { id: "ok" };
    },
  });
  expect(readBusinessWrite(s, user, business, "expense")).toEqual(replacement);
  expect(readBusinessWrite(s, user, business, "cash")).toEqual(cash);
});
it("encrypted checkpoint survives a fresh tab, rejects replacement and wrong passphrase", async () => {
  const s = storage(),
    device = storage(),
    fresh = storage();
  storeBusinessWrite(s, expense);
  const pass = "long test passphrase";
  await saveDeviceCheckpoint(s, device, user, business, ["expense"], pass);
  expect(device.getItem(device.key(0)!)).not.toContain("Secret fixture");
  expect(hasDeviceCheckpoint(device, user, business)).toBe(true);
  await expect(saveDeviceCheckpoint(s, device, user, business, ["expense"], pass)).rejects.toThrow(
    /already exists/,
  );
  await expect(
    restoreDeviceCheckpoint(fresh, device, user, business, ["expense"], "wrong passphrase"),
  ).rejects.toThrow();
  expect(await restoreDeviceCheckpoint(fresh, device, user, business, ["expense"], pass)).toBe(1);
  expect(readBusinessWrite(fresh, user, business, "expense")).toEqual(expense);
  removeDeviceCheckpoint(device, user, business);
  expect(hasDeviceCheckpoint(device, user, business)).toBe(false);
});

it("reconnect sync does not post a record that changed since review", async () => {
  const s = storage();
  storeBusinessWrite(s, expense);
  const { snapshotWorkspace } = await import("./workspace-sync");
  const expectedSlots = snapshotWorkspace(s, user, business, ["expense", "cash"]);
  storeBusinessWrite(s, cash);
  let calls = 0;
  await expect(
    syncWorkspace({
      storage: s,
      user,
      business,
      allowed: ["expense", "cash"],
      expectedSlots,
      active: () => true,
      online: () => true,
      postPos: async () => ({ id: "pos" }),
      post: async () => {
        calls++;
        return { id: "ok" };
      },
    }),
  ).rejects.toThrow(/changed/);
  expect(calls).toBe(0);
  expect(readBusinessWrite(s, user, business, "expense")).toEqual(expense);
});

it("preserves the pending request when its acknowledgement arrives after workspace deactivation", async () => {
  const s = storage();
  storeBusinessWrite(s, expense);
  storeBusinessWrite(s, cash);
  let active = true;
  const result = await syncWorkspace({
    storage: s,
    user,
    business,
    allowed: ["expense", "cash"],
    active: () => active,
    online: () => true,
    postPos: async () => ({ id: "pos" }),
    post: async () => {
      active = false;
      return { id: "posted" };
    },
  });
  expect(result).toEqual({ confirmed: 0, blocked: "expense" });
  expect(readBusinessWrite(s, user, business, "expense")).toEqual(expense);
  expect(readBusinessWrite(s, user, business, "cash")).toEqual(cash);
});

it("persists only encrypted envelopes and restores reviewed IndexedDB checkpoints without overwrite", async () => {
  const { deviceScope, saveIndexedCheckpoint, restoreIndexedCheckpoint, removeIndexedCheckpoint } =
    await import("./indexed-recovery");
  const entries = new Map<string, string>();
  const device = {
    read: async (key: string) => entries.get(key) ?? null,
    compareAndSet: async (key: string, before: string | null, after: string | null) => {
      if ((entries.get(key) ?? null) !== before) return false;
      if (after === null) entries.delete(key);
      else entries.set(key, after);
      return true;
    },
  };
  const s = storage(),
    fresh = storage(),
    pass = "a strong fixture passphrase";
  storeBusinessWrite(s, expense);
  await saveIndexedCheckpoint(device, s, user, business, ["expense"], pass, false);
  expect(entries.get(deviceScope(user, business))).not.toContain("Secret fixture");
  await expect(
    saveIndexedCheckpoint(device, s, user, business, ["expense"], pass, false),
  ).rejects.toThrow(/exists/);
  await expect(
    restoreIndexedCheckpoint(device, fresh, user, business, ["cash"], pass),
  ).rejects.toThrow(/role/);
  await expect(
    restoreIndexedCheckpoint(device, fresh, business, user, ["expense"], pass),
  ).rejects.toThrow(/No device/);
  expect(await restoreIndexedCheckpoint(device, fresh, user, business, ["expense"], pass)).toBe(1);
  expect(readBusinessWrite(fresh, user, business, "expense")).toEqual(expense);
  await expect(
    restoreIndexedCheckpoint(device, fresh, user, business, ["expense"], pass),
  ).rejects.toThrow(/Existing pending/);
  await removeIndexedCheckpoint(device, user, business);
  expect(entries.size).toBe(0);
});
