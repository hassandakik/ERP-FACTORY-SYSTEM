import { describe, expect, it } from "vitest";
import type { PosAutoSaveState } from "../pos-components/posTypes";
import { hasUnsavedSale, prepareAutoSave } from "./posDraftFingerprint";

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
  it("protects customer and credit-sale changes against the saved fingerprint", () => {
    const savedFingerprint = prepareAutoSave(state)?.fingerprint ?? "";
    expect(
      hasUnsavedSale(
        { ...state, isCreditSale: true, paymentAccountType: "credit", selectedCustomerId: "42" },
        savedFingerprint
      )
    ).toBe(true);
    expect(hasUnsavedSale({ ...state, selectedCustomerId: "42" }, savedFingerprint)).toBe(true);
  });

  it("protects changes to the POS draft currency and approved exchange rate", () => {
    const currencyState: PosAutoSaveState = {
      ...state,
      draftCurrency: { activeCurrency: "ZMW", exchangeRate: 27.5 },
    };
    const savedFingerprint = prepareAutoSave(currencyState)?.fingerprint ?? "";
    expect(savedFingerprint).not.toBe("");
    expect(
      hasUnsavedSale(
        { ...currencyState, draftCurrency: { activeCurrency: "ZMW", exchangeRate: 28 } },
        savedFingerprint
      )
    ).toBe(true);
    expect(
      hasUnsavedSale(
        { ...currencyState, draftCurrency: { activeCurrency: "USD", exchangeRate: null } },
        savedFingerprint
      )
    ).toBe(true);
  });

  it("protects changed quantities, notes and payment details", () => {
    expect(hasUnsavedSale({ ...state, rows: [{ ...line, quantity: 4 }] }, saved)).toBe(true);
    expect(hasUnsavedSale({ ...state, notes: "Updated" }, saved)).toBe(true);
    expect(hasUnsavedSale({ ...state, paymentAccountId: "3" }, saved)).toBe(true);
  });
});
