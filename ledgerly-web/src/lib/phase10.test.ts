import { describe, expect, it, vi } from "vitest";
import {
  posSyncPayload,
  storePendingPos,
  readPendingPos,
  removePendingPos,
  hasPendingPos,
  clearPendingPos,
  type PendingPos,
} from "./pos-sync";
import { selectBarcodeFormats, singleBarcode, stopCamera } from "./camera-barcode";
import { internationalPhone, reminderLinks } from "./payment-reminder";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const entry: PendingPos = {
  business_id: uuid(1),
  user_id: uuid(2),
  request_id: uuid(3),
  queued_at: "2026-12-29T12:00:00Z",
  attempted: false,
  payload: {
    party_id: null,
    account_id: uuid(4),
    paid_minor: 100,
    payment_method: "cash",
    due_date: null,
    items: [
      {
        product_id: uuid(5),
        item_name: "Rice",
        quantity: 1,
        unit_price_minor: 100,
        discount_minor: 0,
        tax_rate_bps: 0,
      },
    ],
  },
};
function storageFixture(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index) => [...map.keys()][index] ?? null,
  };
}
describe("tab-scoped POS synchronization", () => {
  it("persists the request ID through reload and isolates business/user scopes", () => {
    const s = storageFixture();
    storePendingPos(s, entry);
    storePendingPos(s, { ...entry, attempted: true });
    expect(readPendingPos(s, uuid(2), uuid(1))).toEqual({ ...entry, attempted: true });
    expect(readPendingPos(s, uuid(6), uuid(1))).toBeNull();
    expect(readPendingPos(s, uuid(2), uuid(6))).toBeNull();
    removePendingPos(s, uuid(2), uuid(1));
    expect(hasPendingPos(s)).toBe(false);
  });
  it("rejects untrusted or malformed persisted payloads and clears only pending keys", () => {
    expect(() => posSyncPayload.parse({ ...entry.payload, secret: "unexpected" })).toThrow();
    expect(() =>
      posSyncPayload.parse({
        ...entry.payload,
        items: [{ ...entry.payload.items[0], quantity: 0.0001 }],
      }),
    ).toThrow();
    const s = storageFixture();
    s.setItem("unrelated", "keep");
    storePendingPos(s, entry);
    clearPendingPos(s);
    expect(s.getItem("unrelated")).toBe("keep");
    expect(hasPendingPos(s)).toBe(false);
  });
});
describe("camera and reminder helpers", () => {
  it("only accepts supported formats and a single safe code", () => {
    expect(selectBarcodeFormats(["code_128", "unknown"])).toEqual(["code_128"]);
    expect(singleBarcode([{ rawValue: "00123" }, { rawValue: "00123" }])).toBe("00123");
    expect(singleBarcode([{ rawValue: "00123" }, { rawValue: "00456" }])).toBeNull();
    expect(singleBarcode([{ rawValue: "bad\u0000code" }])).toBeNull();
    const stop = vi.fn();
    stopCamera({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    expect(stop).toHaveBeenCalledOnce();
  });
  it("only opens explicitly international user-selected message drafts", () => {
    expect(internationalPhone("9840000000")).toBeNull();
    expect(reminderLinks(" +977 (984) 000-0000 ", "Due & paid?")).toEqual({
      whatsapp: "https://wa.me/9779840000000?text=Due%20%26%20paid%3F",
      sms: "sms:+9779840000000?body=Due%20%26%20paid%3F",
    });
    expect(reminderLinks("+9779840000000&body=bad", "hello")).toBeNull();
  });
});
