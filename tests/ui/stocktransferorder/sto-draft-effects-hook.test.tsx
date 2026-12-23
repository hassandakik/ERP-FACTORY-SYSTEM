import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  savedChargesForEditing,
  useStockTransferOrderDraftEffects,
} from "@/pages/stock-transfer-order/useStockTransferOrderDraftEffects";
import type { ExistingStockTransfer } from "@/pages/stocktransferorder/types";

type Input = Parameters<typeof useStockTransferOrderDraftEffects>[0];

const KEY = "sto-draft-test";
const DATE = new Date(2026, 11, 23);
const savedCharge = {
  description: "Freight",
  debitAccountId: 11,
  creditAccountId: 22,
  amount: "50",
  currency: "USD",
  fxRateToUsd: "1",
};
const postedTransfer: ExistingStockTransfer = {
  id: 7,
  chargeRevision: 1,
  chargeLifecycleStatus: "posted",
  charges: [savedCharge],
  destinationLocationId: 3,
  items: [{ stockItemId: 5, sourceLocationId: 2, quantity: "4", rate: "1.5" }],
};
const orderItems = [
  {
    stockItemId: 5,
    stockItemName: "Bolt",
    stockItemCode: "B1",
    uom: "pc",
    sourceLocationId: 2,
    sourceLocationName: "Main",
    quantity: 4,
    availableQty: 4,
    rate: 1.5,
  },
];

function input(overrides: Partial<Input> = {}): Input {
  return {
    charges: savedChargesForEditing(postedTransfer),
    draftKey: KEY,
    hasDraft: false,
    setHasDraft: vi.fn(),
    selectedLocationIds: [2],
    destinationLocationId: 3,
    editDataLoaded: true,
    editVoucherId: 7,
    existingTransfer: postedTransfer,
    existingVoucher: { optional: false, voucherDate: "2026-12-23" },
    isOptional: false,
    locations: [],
    orderItems,
    setAutosaveStatus: vi.fn(),
    setCharges: vi.fn(),
    setDestinationLocationId: vi.fn(),
    setEditDataLoaded: vi.fn(),
    setOrderItems: vi.fn(),
    setSelectedLocationIds: vi.fn(),
    stockItems: [],
    transferDate: DATE,
    ...overrides,
  } as unknown as Input;
}

function cache(value: Input) {
  return JSON.stringify({
    destinationLocationId: value.destinationLocationId,
    orderItems: value.orderItems,
    charges: value.charges,
    selectedLocationIds: value.selectedLocationIds,
    transferDate: value.transferDate.toISOString(),
    isOptional: value.isOptional,
  });
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("stock transfer order draft effects", () => {
  it("gives saved charges stable row ids and treats missing charges as none", () => {
    expect(savedChargesForEditing(postedTransfer)).toEqual([
      { ...savedCharge, id: "saved-7-0", debitAccountId: "11", creditAccountId: "22" },
    ]);
    expect(savedChargesForEditing({ id: 8 })).toEqual([]);
  });

  it("loads an edited transfer even when its item, location or numbers are missing", () => {
    const value = input({
      editDataLoaded: false,
      existingTransfer: {
        id: 9,
        destinationLocationId: null,
        items: [{ stockItemId: 99, sourceLocationId: null, quantity: "n/a", rate: null }],
      },
      locations: [{ id: 1, name: "Other" }] as Input["locations"],
      stockItems: [{ id: 1, name: "Other", code: "O", uom: "kg" }] as Input["stockItems"],
    });
    renderHook(() => useStockTransferOrderDraftEffects(value));
    expect(value.setDestinationLocationId).not.toHaveBeenCalled();
    expect(value.setSelectedLocationIds).toHaveBeenCalledWith([]);
    expect(value.setOrderItems).toHaveBeenCalledWith([
      {
        stockItemId: 99,
        stockItemName: "",
        stockItemCode: "",
        uom: "",
        sourceLocationId: 0,
        sourceLocationName: "",
        quantity: 0,
        availableQty: 0,
        rate: 0,
      },
    ]);
    expect(value.setCharges).not.toHaveBeenCalled();
    expect(value.setEditDataLoaded).toHaveBeenCalledWith(true);
  });

  it("drops an old cached copy of an untouched posted order", () => {
    const value = input({ hasDraft: true });
    localStorage.setItem(KEY, cache(value));
    renderHook(() => useStockTransferOrderDraftEffects(value));
    expect(value.setHasDraft).toHaveBeenCalledWith(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(value.setAutosaveStatus).toHaveBeenCalledWith("idle");
  });

  it("keeps a cached copy that differs from what is shown", () => {
    const value = input({ hasDraft: true });
    const differing = JSON.stringify({ ...JSON.parse(cache(value)), isOptional: true });
    localStorage.setItem(KEY, differing);
    renderHook(() => useStockTransferOrderDraftEffects(value));
    expect(value.setHasDraft).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe(differing);
    expect(value.setAutosaveStatus).not.toHaveBeenCalled();
  });

  it("leaves the draft flag alone when nothing is cached", () => {
    const value = input({ hasDraft: true });
    renderHook(() => useStockTransferOrderDraftEffects(value));
    expect(value.setHasDraft).not.toHaveBeenCalled();
    expect(value.setAutosaveStatus).not.toHaveBeenCalled();
  });

  it("reports a draft that cannot be stored", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });
    const value = input({ existingTransfer: { ...postedTransfer, items: undefined } });
    renderHook(() => useStockTransferOrderDraftEffects(value));
    expect(value.setAutosaveStatus).toHaveBeenCalledWith("failed");
  });
});
