import { describe, expect, it, vi } from "vitest";
import { acknowledgePending } from "./pending-ack";

const id = "00000000-0000-4000-8000-000000000001";
function slot(value: string | null) {
  return {
    getItem: vi.fn(() => value),
    removeItem: vi.fn(),
  } as unknown as Storage;
}
describe("pending financial acknowledgement", () => {
  it("clears only the exact acknowledged draft", () => {
    const storage = slot("original");
    expect(acknowledgePending(storage, "slot", "original", { id })).toEqual({ id });
    expect(storage.removeItem).toHaveBeenCalledWith("slot");
  });
  it.each([null, {}, { id: "" }, { id: "not-a-uuid" }])(
    "preserves draft for invalid acknowledgement %j",
    (result) => {
      const storage = slot("original");
      expect(() => acknowledgePending(storage, "slot", "original", result)).toThrow();
      expect(storage.removeItem).not.toHaveBeenCalled();
    },
  );
  it.each([null, "replacement"])("preserves newer or cleared slots %j", (value) => {
    const storage = slot(value);
    expect(() => acknowledgePending(storage, "slot", "original", { id })).toThrow();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
});
