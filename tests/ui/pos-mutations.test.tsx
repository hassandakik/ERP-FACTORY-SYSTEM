/**
 * How the POS screen saves sales and drafts
 * (client/src/pages/pos/hooks/usePosSaleSubmission.ts and usePosDraftMutations.ts).
 *
 * The sale hook picks the posting route from the company: an edit goes to the
 * voucher sales editor; an ordinary company posts to /api/pos/sales; a
 * Supplier Partner first asks the server whether it is Golden Coast, then
 * either posts the atomic HADI sale or falls back to the generic SP sale - and
 * fails closed on any other readiness answer, so Golden Coast never drifts
 * back to legacy accounting. These cases pin each route's request and what the
 * screen is told afterwards.
 */
import { defined } from "@shared/defined";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  invalidateQueries: vi.fn(),
  invalidateCustomerBalances: vi.fn(),
  invalidateLocationInventoryQueries: vi.fn(),
  upsertPosDraftSummary: vi.fn(),
  removePosDraftSummary: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useMutation: (options: {
    mutationFn: (variables: unknown) => Promise<unknown>;
    onSuccess?: (data: unknown, variables: unknown) => unknown;
    onError?: (error: unknown, variables: unknown) => void;
  }) => ({
    isPending: false,
    mutate: (variables?: unknown) =>
      options.mutationFn(variables).then(
        (data) => options.onSuccess?.(data, variables),
        (error) => options.onError?.(error, variables)
      ),
  }),
}));
vi.mock("@/lib/queryClient", () => ({
  apiRequest: harness.apiRequest,
  queryClient: { invalidateQueries: harness.invalidateQueries },
  invalidateCustomerBalances: harness.invalidateCustomerBalances,
  keyStartsWith: (prefix: string) => `startsWith:${prefix}`,
}));
vi.mock("@/api/inventoryApi", () => ({
  invalidateLocationInventoryQueries: harness.invalidateLocationInventoryQueries,
}));
vi.mock("@/api/posApi", () => ({
  upsertPosDraftSummary: harness.upsertPosDraftSummary,
  removePosDraftSummary: harness.removePosDraftSummary,
}));

import { useToast } from "@/hooks/use-toast";
import { usePosSaleSubmission } from "@/pages/pos/hooks/usePosSaleSubmission";
import { usePosDraftMutations } from "@/pages/pos/hooks/usePosDraftMutations";

const LOCATION = { id: 12, name: "Lusaka Shop", whatsappGroupChatId: null } as NonNullable<Options["activeLocation"]>;
const ROWS = [
  { stockItemId: 5, itemName: "Shirt", stockItemCode: "SH5", configuredPrice: 9, quantity: 2, rate: 10, amount: 20 },
  { stockItemId: 6, itemName: "Jeans", stockItemCode: "JN6", configuredPrice: 20, quantity: 1, rate: 25, amount: 25 },
  { stockItemId: 0, itemName: "", quantity: 1, rate: 1, amount: 1 },
  { stockItemId: 7, itemName: "Free sample", quantity: 1, rate: 0, amount: 0 },
] as never[];

const SALE = {
  locationId: 12,
  voucherDate: "2026-11-06",
  paymentAccountType: "cash",
  paymentAccountId: 3,
  isCreditSale: false,
  currency: "USD",
  notes: "  Mary Banda  ",
  clientSaleId: "sale-uuid-1",
  items: [
    { stockItemId: 5, quantity: 2, rate: 10, salesItemId: 501 },
    { stockItemId: 6, quantity: 1, rate: 25, salesItemId: 502, originalCurrencyRate: "525" },
  ],
};

function setters() {
  return { onSaved: vi.fn(), onQueued: vi.fn(), setCurrentDraftId: vi.fn(), setLastAutosaved: vi.fn(), toast: vi.fn() };
}

type Options = Partial<Parameters<typeof usePosSaleSubmission>[0] & Parameters<typeof usePosDraftMutations>[0]>;

function renderPos(options: Options = {}) {
  const spies = setters();
  const clientSaleIdRef = { current: "sale-uuid-1" };
  const lastSavedFingerprintRef = { current: "" };
  const params = {
    activeLocation: LOCATION,
    clientSaleIdRef,
    rows: ROWS,
    isCreditSale: false,
    paymentAccountType: "cash",
    paymentAccountId: "3",
    selectedCustomerId: "",
    currentDraftId: null,
    notes: "Mary Banda",
    lastSavedFingerprintRef,
    ...spies,
    ...options,
  } as Parameters<typeof usePosSaleSubmission>[0] & Parameters<typeof usePosDraftMutations>[0];
  const { result } = renderHook(() => ({
    saveMutation: usePosSaleSubmission(params),
    ...usePosDraftMutations(params),
    message: useToast().toasts[0],
  }));
  return { result, spies, clientSaleIdRef, lastSavedFingerprintRef };
}
const savedSale = (spies: ReturnType<typeof setters>) => spies.onSaved.mock.calls.at(-1)?.[0];

const json = (body: unknown) => ({ json: async () => body });
const lastRequest = () => defined(harness.apiRequest.mock.calls.at(-1), "an API request");
const titles = (toast: ReturnType<typeof vi.fn>) => toast.mock.calls.map(([arg]) => arg.title);

function readiness(status: number, body: unknown) {
  globalThis.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }) as Response);
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

beforeEach(() => {
  for (const spy of Object.values(harness)) spy.mockReset();
  harness.apiRequest.mockResolvedValue(json({ voucher: { id: 900, voucherNumber: "SALE-900", customerId: 44 } }));
  // A recognisable stand-in, not shaped like a real UUID.
  const freshUuid: string = "fresh-uuid";
  vi.spyOn(crypto, "randomUUID").mockReturnValue(freshUuid as ReturnType<typeof crypto.randomUUID>);
});

describe("saving a sale", () => {
  it("refuses every write from a view-only POS account", async () => {
    const { result, spies } = renderPos({ writesDisabled: true });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
      await result.current.saveDraftMutation.mutate(undefined);
      await result.current.deleteDraftMutation.mutate(3);
    });

    expect(harness.apiRequest).not.toHaveBeenCalled();
    expect(spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "This POS account is view-only." })
    );
  });

  it("posts an ordinary company's sale and tells the screen it saved", async () => {
    const { result, spies, clientSaleIdRef } = renderPos();
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(lastRequest()).toEqual(["POST", "/api/pos/sales", SALE]);
    expect(clientSaleIdRef.current).toBe("fresh-uuid");
    expect(spies.onSaved).toHaveBeenCalledWith({
      sale: { voucher: { id: 900, voucherNumber: "SALE-900", customerId: 44 } },
      isNew: true,
      whatsAppTarget: null,
    });
    expect(harness.invalidateLocationInventoryQueries).toHaveBeenCalledWith(12);
    expect(harness.invalidateCustomerBalances).toHaveBeenCalledWith(44);
    expect(spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Sale Saved", description: "Sale SALE-900 has been saved successfully." })
    );
  });

  it("names the WhatsApp target of a new sale when the location has a group", async () => {
    const { result, spies } = renderPos({ activeLocation: { ...LOCATION, whatsappGroupChatId: "group-1" } });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(savedSale(spies).whatsAppTarget).toEqual({ voucherId: 900, locationId: 12 });
  });

  it("names the server's location as the WhatsApp target when the sale has no active location", async () => {
    harness.apiRequest.mockResolvedValue(
      json({ voucher: { id: 901, voucherNumber: "SALE-901" }, location: { id: 15, whatsappGroupChatId: "group-2" } })
    );
    const { result, spies } = renderPos({ activeLocation: null });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(savedSale(spies).whatsAppTarget).toEqual({ voucherId: 901, locationId: 15 });
  });

  it("announces a closed-period correction instead of an ordinary save", async () => {
    harness.apiRequest.mockResolvedValue(
      json({ closedPeriodCorrection: true, message: "Correction posted.", correctionAmount: "5.00" })
    );
    const onCorrectionSaved = vi.fn();
    const { result, spies } = renderPos({ editVoucherId: "77", onCorrectionSaved });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(spies.toast).toHaveBeenCalledWith({
      title: "Closed-period correction saved",
      description: "Correction posted. Difference: USD 5.00",
    });
    expect(onCorrectionSaved).toHaveBeenCalledTimes(1);
    expect(spies.onSaved).not.toHaveBeenCalled();
    expect(titles(spies.toast)).not.toContain("Sale Updated");
  });

  it("edits through the voucher sales editor, keeping the original payment for a POS user", async () => {
    const { result, spies } = renderPos({ editVoucherId: "77", posUser: { id: "u" } });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    const [method, url, body] = lastRequest();
    expect([method, url]).toEqual(["PUT", "/api/vouchers/77/sales"]);
    expect(body).not.toHaveProperty("paymentAccountType");
    expect(body.items).toEqual([
      { id: 501, stockItemId: 5, quantity: "2", sellingPrice: "10" },
      { id: 502, stockItemId: 6, quantity: "1", sellingPrice: "25", originalCurrencyRate: "525" },
    ]);
    expect(savedSale(spies)).toMatchObject({ isNew: false, whatsAppTarget: null });
    expect(harness.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/vouchers/77"] });
    expect(titles(spies.toast)).toContain("Sale Updated");
  });

  it("lets an ERP edit change the payment account and names the target company", async () => {
    const { result } = renderPos({ editVoucherId: "77", goldenCoastParentCompanyId: 4 });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(lastRequest()[2]).toMatchObject({ paymentAccountType: "cash", paymentAccountId: 3, targetCompanyId: 4 });
  });

  it("reports a failed save, worded for a save or an update", async () => {
    harness.apiRequest.mockRejectedValue(new Error(""));
    const { result, spies } = renderPos({ editVoucherId: "77" });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Save failed", description: "Failed to update sale", variant: "destructive" })
    );

    const created = renderPos();
    await act(async () => {
      await created.result.current.saveMutation.mutate(SALE);
    });
    expect(created.spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Save failed", description: "Failed to save sale" })
    );
  });
});

describe("Supplier Partner and Golden Coast sales", () => {
  it("posts a known Golden Coast company's sale to its parent", async () => {
    const { result } = renderPos({ isSpCompany: true, isGoldenCoastPhase6: true, goldenCoastParentCompanyId: 4 });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(lastRequest()).toEqual(["POST", "/api/pos/sales", { ...SALE, targetCompanyId: 4 }]);
    expect(harness.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/sp/stock"] });
    // The till shows quantities from the shop's inventory list, which this sale reduced.
    expect(harness.invalidateLocationInventoryQueries).toHaveBeenCalledWith(12);
  });

  it("asks a Supplier Partner whether it is Golden Coast, then posts the HADI sale with its revenue voucher", async () => {
    readiness(200, { automaticHadiPair: { hadiCompanyId: 9 } });
    harness.apiRequest.mockResolvedValue(
      json({
        revenueUsd: "45",
        postings: [{ role: "cash" }, { role: "revenue", voucher: { voucherNumber: "GC-REV-1" } }],
        automaticHadiCollection: { id: 1 },
      })
    );
    const { result, spies } = renderPos({ isSpCompany: true });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    const [method, url, body] = lastRequest();
    expect([method, url]).toEqual(["POST", "/api/sp/golden-coast/phase6/pos-sale?targetCompanyId=9"]);
    expect(body).toEqual({
      locationId: 12,
      saleDate: "2026-11-06",
      customerName: "Mary Banda",
      clientRequestId: "sale-uuid-1",
      notes: "  Mary Banda  ",
      lines: [
        { stockItemId: 5, qty: "2", unitPriceUsd: "10.00" },
        { stockItemId: 6, qty: "1", unitPriceUsd: "25.00" },
      ],
    });
    expect(savedSale(spies).sale).toEqual(
      expect.objectContaining({
        voucherNumber: "GC-REV-1",
        grandTotal: "45.00",
        customer: { id: null, code: null, name: "Mary Banda" },
        automaticHadiCollection: { id: 1 },
        items: [
          expect.objectContaining({ stockItemName: "Shirt", quantity: "2", rate: "10.00", amount: "20.00" }),
          expect.objectContaining({ stockItemName: "Jeans", quantity: "1", rate: "25.00", amount: "25.00" }),
        ],
      })
    );
  });

  it("refuses a Golden Coast sale without a HADI pair or a stable client sale id", async () => {
    readiness(200, { automaticHadiPair: null });
    const first = renderPos({ isSpCompany: true });
    await act(async () => {
      await first.result.current.saveMutation.mutate(SALE);
    });
    expect(first.spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Golden Coast POS is not ready for automatic HADI cash routing." })
    );

    readiness(200, { automaticHadiPair: { hadiCompanyId: 9 } });
    const second = renderPos({ isSpCompany: true });
    await act(async () => {
      await second.result.current.saveMutation.mutate({ ...SALE, clientSaleId: "" });
    });
    expect(second.spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Golden Coast POS requires a stable client sale id." })
    );
    expect(harness.apiRequest).not.toHaveBeenCalled();
  });

  it("uses the generic SP sale only when the server says the company is not Golden Coast", async () => {
    readiness(409, { code: "GC_PHASE6_NOT_CONFIGURED" });
    harness.apiRequest.mockResolvedValue(
      json({
        id: 31,
        voucherId: 310,
        totalSalePriceUsd: "45",
        saleDate: "2026-11-06",
        customerName: "Mary Banda",
        lines: [{ stockItemId: 5, articleCode: "SH5", qtySold: "2", salePricePerUnit: "10", saleTotal: "20" }],
      })
    );
    const { result, spies } = renderPos({ isSpCompany: true });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(lastRequest()).toEqual([
      "POST",
      "/api/sp/sales",
      {
        saleDate: "2026-11-06",
        customerName: "Mary Banda",
        paymentAccountType: "cash",
        paymentAccountId: 3,
        notes: "  Mary Banda  ",
        saleLines: [
          { stockItemId: 5, qtySold: "2", salePricePerUnit: "10" },
          { stockItemId: 6, qtySold: "1", salePricePerUnit: "25" },
        ],
      },
    ]);
    expect(savedSale(spies).sale).toEqual(
      expect.objectContaining({
        voucher: { id: 310, voucherNumber: "SP-SALE-31", customerId: undefined },
        grandTotal: "45.00",
        items: [expect.objectContaining({ stockItemName: "SH5", amount: "20" })],
      })
    );
  });

  it.each([
    ["an unhealthy HADI setup", 500, { message: "HADI pair is inactive" }, "HADI pair is inactive"],
    ["a different 409", 409, { code: "SOMETHING_ELSE" }, "Unable to verify Golden Coast POS accounting readiness."],
    ["an unreadable answer", 503, undefined, "Unable to verify Golden Coast POS accounting readiness."],
  ])("fails closed on %s instead of falling back to legacy accounting", async (_label, status, body, message) => {
    globalThis.fetch = vi.fn(
      async () =>
        ({
          ok: false,
          status,
          json: async () => {
            if (body === undefined) throw new SyntaxError("not json");
            return body;
          },
        }) as Response
    );
    const { result, spies } = renderPos({ isSpCompany: true });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(harness.apiRequest).not.toHaveBeenCalled();
    expect(spies.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Save failed", description: message }));
  });

  it("clears the accepted cart when the sale is queued offline, without a failure toast", async () => {
    harness.apiRequest.mockRejectedValue(Object.assign(new Error("queued"), { name: "OfflineQueued" }));
    const { result, spies, clientSaleIdRef } = renderPos();
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(clientSaleIdRef.current).toBe("fresh-uuid");
    expect(spies.onQueued).toHaveBeenCalledTimes(1);
    expect(spies.onSaved).not.toHaveBeenCalled();
    expect(spies.toast).not.toHaveBeenCalled();
  });

  it("renews the sale request when Golden Coast reports a changed request, and asks to save again", async () => {
    harness.apiRequest.mockRejectedValue(
      Object.assign(new Error("conflict"), { code: "POSTING_IDEMPOTENCY_CONFLICT" })
    );
    const { result, spies, clientSaleIdRef } = renderPos({ isSpCompany: true, isGoldenCoastPhase6: true });
    await act(async () => {
      await result.current.saveMutation.mutate(SALE);
    });

    expect(clientSaleIdRef.current).toBe("fresh-uuid");
    expect(titles(spies.toast)).toEqual(["Sale request refreshed"]);
  });
});

describe("drafts", () => {
  it("saves only priced lines with a stock item, and records what was saved", async () => {
    harness.apiRequest.mockResolvedValue(json({ id: 61 }));
    const { result, spies, lastSavedFingerprintRef } = renderPos();
    await act(async () => {
      await result.current.saveDraftMutation.mutate(undefined);
    });

    expect(lastRequest()).toEqual([
      "POST",
      "/api/pos/drafts",
      {
        locationId: 12,
        paymentAccountType: "cash",
        paymentAccountId: 3,
        isCreditSale: false,
        notes: "Mary Banda",
        items: [
          { stockItemId: 5, quantity: "2", rate: "10", amount: "20" },
          { stockItemId: 6, quantity: "1", rate: "25", amount: "25" },
        ],
      },
    ]);
    expect(spies.setCurrentDraftId).toHaveBeenCalledWith(61);
    expect(harness.upsertPosDraftSummary).toHaveBeenCalledWith(12, { id: 61 }, [ROWS[0], ROWS[1]]);
    expect(JSON.parse(lastSavedFingerprintRef.current).items).toEqual([
      { id: 5, qty: 2, rate: 10 },
      { id: 6, qty: 1, rate: 25 },
    ]);
    expect(result.current.message?.title).toBe("Draft Saved");
  });

  it("saves the original Kwacha denomination and ngwee-rounded line amounts", async () => {
    harness.apiRequest.mockResolvedValue(json({ id: 62, currencyCode: "ZMW", exchangeRate: "20.8000000000" }));
    const { result, lastSavedFingerprintRef } = renderPos({
      draftCurrency: { activeCurrency: "ZMW", exchangeRate: 20.8 },
      rows: [{ stockItemId: 5, quantity: 0.5, rate: 0.03, rateUSD: 0.03 / 20.8, amount: 0.02 }] as never[],
    });
    await act(async () => {
      await result.current.saveDraftMutation.mutate(undefined);
    });
    expect(lastRequest()[2]).toMatchObject({
      currencyCode: "ZMW",
      exchangeRate: "20.8000000000",
      items: [{ stockItemId: 5, quantity: "0.5", rate: "0.030000", amount: "0.02" }],
    });
    expect(JSON.parse(lastSavedFingerprintRef.current).currencyCode).toBe("ZMW");
  });

  it("updates the open draft, recording a credit sale against its customer", async () => {
    harness.apiRequest.mockResolvedValue(json({ id: 61 }));
    const { result } = renderPos({ currentDraftId: 61, isCreditSale: true, selectedCustomerId: "88" });
    await act(async () => {
      await result.current.saveDraftMutation.mutate(undefined);
    });

    const [method, url, body] = lastRequest();
    expect([method, url]).toEqual(["PATCH", "/api/pos/drafts/61"]);
    expect(body).toMatchObject({ paymentAccountType: "credit", paymentAccountId: 88, isCreditSale: true });
  });

  it("refuses a draft with no location or no saleable line", async () => {
    const noLocation = renderPos({ activeLocation: null });
    await act(async () => {
      await noLocation.result.current.saveDraftMutation.mutate(undefined);
    });
    expect(noLocation.result.current.message?.description).toBe("No location selected");

    const noItems = renderPos({ rows: [ROWS[2], ROWS[3]] });
    await act(async () => {
      await noItems.result.current.saveDraftMutation.mutate(undefined);
    });
    expect(noItems.result.current.message?.description).toBe("No items to save");
    expect(harness.apiRequest).not.toHaveBeenCalled();
  });

  it("deletes a draft and drops it from the location's draft list", async () => {
    const { result } = renderPos();
    await act(async () => {
      await result.current.deleteDraftMutation.mutate(61);
    });

    expect(lastRequest()).toEqual(["DELETE", "/api/pos/drafts/61"]);
    expect(harness.removePosDraftSummary).toHaveBeenCalledWith(12, 61);
    expect(result.current.message?.title).toBe("Draft Deleted");
  });

  it("says why a draft could not be deleted, and keeps it in the list", async () => {
    harness.removePosDraftSummary.mockClear();
    harness.apiRequest.mockRejectedValue(new Error("Draft is open on another till"));
    const { result } = renderPos();
    await act(async () => {
      await result.current.deleteDraftMutation.mutate(61);
    });

    expect(result.current.message).toMatchObject({
      title: "Delete failed",
      description: "Draft is open on another till",
      variant: "destructive",
    });
    expect(harness.removePosDraftSummary).not.toHaveBeenCalled();
  });
});
