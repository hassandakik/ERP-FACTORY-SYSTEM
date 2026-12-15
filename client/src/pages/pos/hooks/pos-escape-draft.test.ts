import { describe, expect, it, vi } from "vitest";
import type { PosAutoSaveState, SaleRow } from "../pos-components/posTypes";
import { hasUnsavedSale } from "./usePosAutosave";

vi.mock("@/lib/queryClient", () => ({ apiRequest: vi.fn() }));
vi.mock("@/api/posApi", () => ({ upsertPosDraftSummary: vi.fn() }));
vi.mock("../sale/posDraftDisplay", () => ({
  draftSaveFields: () => ({}),
  draftItemFingerprint: (rows: SaleRow[]) =>
    rows.map((row) => ({ id: row.stockItemId, qty: row.quantity, rate: row.rate })),
}));

const line = { id: "1", itemName: "Cotton", stockItemId: 3, quantity: 2, rate: 5, rateUSD: 5, amount: 10 };
const settlement = {
  notes: "",
  isCreditSale: false,
  paymentAccountType: "cash",
  paymentAccountId: "2",
  selectedCustomerId: null,
};
const state: PosAutoSaveState = {
  activeLocation: { id: 1 },
  rows: [line],
  currentDraftId: 8,
  saveDraftIsPending: false,
  ...settlement,
};
const saved = JSON.stringify({ items: [{ id: 3, qty: 2, rate: 5 }], ...settlement });

describe("POS leave protection", () => {
  it("does not ask for an empty or already autosaved cart", () => {
    expect(hasUnsavedSale({ ...state, rows: [] }, "")).toBe(false);
    expect(hasUnsavedSale(state, saved)).toBe(false);
  });
  it("protects partial lines that would be skipped by autosave", () => {
    expect(hasUnsavedSale({ ...state, rows: [line, { ...line, id: "2", quantity: 0 }] }, saved)).toBe(true);
  });
  it("protects changed quantities, notes and payment details", () => {
    expect(hasUnsavedSale({ ...state, rows: [{ ...line, quantity: 4 }] }, saved)).toBe(true);
    expect(hasUnsavedSale({ ...state, notes: "Updated" }, saved)).toBe(true);
    expect(hasUnsavedSale({ ...state, paymentAccountId: "3" }, saved)).toBe(true);
  });
});
