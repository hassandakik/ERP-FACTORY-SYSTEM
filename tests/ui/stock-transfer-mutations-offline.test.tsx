import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StockTransferFormData } from "@/pages/vouchers/stocktransferform/types";
import type { useStockTransferFormMutations as UseMutations } from "@/pages/vouchers/stock-transfer-form/useStockTransferFormMutations";

type Inputs = Parameters<typeof UseMutations>[0];

const data: StockTransferFormData = {
  voucherDate: new Date(2026, 11, 18),
  destinationLocationId: 5,
  entries: [
    {
      sourceLocationId: 2,
      sourceLocationName: "Source",
      stockItemId: 7,
      stockItemCode: "A7",
      stockItemName: "Shirt",
      quantity: "3",
      rate: "4",
    },
    {
      sourceLocationId: 2,
      sourceLocationName: "Source",
      stockItemId: 0,
      stockItemCode: "",
      stockItemName: "",
      quantity: "3",
      rate: "4",
    },
  ],
  optional: false,
};

let setKnownOffline: (offline: boolean) => void;

async function mount(overrides: Partial<Inputs> = {}) {
  const { useStockTransferFormMutations } =
    await import("@/pages/vouchers/stock-transfer-form/useStockTransferFormMutations");
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const request = vi.fn(async (_method: string, _url: string, _payload?: unknown) => Response.json({ id: 42 }));
  const toast = vi.fn();
  const inputs = {
    hydratedVoucherIdRef: { current: null },
    lastKnownTransferIdRef: { current: null },
    savingTransferRevisionRef: { current: false },
    locations: [{ id: 5, name: "Destination" }],
    modeApiRequest: request,
    modePrefix: "/erp",
    pendingTransferRevisions: [],
    selectedCompany: null,
    setApproveRevisionTarget: vi.fn(),
    setImportDestLocation: vi.fn(),
    setImportDialogOpen: vi.fn(),
    setImportFile: vi.fn(),
    setImportNotes: vi.fn(),
    setImportPreview: vi.fn(),
    setImportValidationResult: vi.fn(),
    setLocation: vi.fn(),
    setTransferRevisionsExpanded: vi.fn(),
    stockTransferToEdit: undefined,
    toast,
    voucherIdToEdit: null,
    voucherToEdit: undefined,
    ...overrides,
  } satisfies Omit<Inputs, "stockTransferForm">;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => {
      const stockTransferForm = useForm<StockTransferFormData>({ defaultValues: data });
      return { ...useStockTransferFormMutations({ ...inputs, stockTransferForm }), stockTransferForm };
    },
    { wrapper },
  );
  return { ...hook, request, toast, inputs };
}

describe("offline stock transfer mutations", () => {
  beforeEach(async () => {
    vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
    vi.resetModules();
    ({ setKnownOffline } = await import("@/lib/offline/connectivityState"));
    setKnownOffline(true);
  });
  afterEach(() => {
    cleanup();
    setKnownOffline(false);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("queues one complete transfer and resets the form without reporting a save failure", async () => {
    const { result, request, toast } = await mount({
      selectedCompany: { id: 1, code: "C1", name: "Company", active: true, companyType: "erp" },
    });
    const queued = new Error("Queued");
    queued.name = "OfflineQueued";
    request.mockRejectedValueOnce(queued);
    await act(async () => {
      await expect(result.current.stockTransferMutation.mutateAsync(data)).rejects.toBe(queued);
    });
    expect(request).toHaveBeenCalledExactlyOnceWith("POST", "/api/stock-transfers", {
      destinationLocationId: 5,
      effectiveDate: "2026-12-18",
      notes: "",
      optional: false,
      allowNegativeInventory: false,
      items: [{ stockItemId: 7, sourceLocationId: 2, quantity: "3", rate: "4" }],
    });
    expect(result.current.stockTransferForm.getValues("destinationLocationId")).toBe(0);
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([{ voucherIdToEdit: 12 }, { savingTransferRevisionRef: { current: true } }, { selectedCompany: null }])(
    "refuses unsafe offline revisions or missing companies",
    async (overrides) => {
      const { result, request, toast } = await mount({
        selectedCompany: { id: 1, code: "C1", name: "Company", active: true, companyType: "erp" },
        ...overrides,
      });
      await act(async () => {
        await expect(result.current.stockTransferMutation.mutateAsync(data)).rejects.toThrow(
          "Reconnect to revise a transfer.",
        );
      });
      expect(request).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Save failed", variant: "destructive" }));
      expect(result.current.stockTransferForm.getValues("destinationLocationId")).toBe(5);
    },
  );
  it("creates the voucher header then its transfer only when online", async () => {
    setKnownOffline(false);
    const { result, request, toast } = await mount();
    await act(async () => {
      await result.current.stockTransferMutation.mutateAsync(data);
    });
    expect(request).toHaveBeenNthCalledWith(
      1,
      "POST",
      "/api/vouchers",
      expect.objectContaining({
        description: "Stock transfer to Destination",
        totalAmount: "12",
        optional: false,
      }),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "POST",
      "/api/stock-transfers",
      expect.objectContaining({
        voucherId: 42,
        destinationLocationId: 5,
      }),
    );
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Stock transfer created successfully" }));
  });

  it.each([true, false])(
    "updates a voucher and finalizes a previously optional transfer (existing transfer: %s)",
    async (hasTransfer) => {
      setKnownOffline(false);
      const { result, request, inputs } = await mount({
        voucherIdToEdit: 12,
        voucherToEdit: { optional: true },
        stockTransferToEdit: hasTransfer ? { id: 19 } : undefined,
      });
      await act(async () => {
        await result.current.stockTransferMutation.mutateAsync({ ...data, notes: "  Revised  " });
      });
      expect(request).toHaveBeenNthCalledWith(
        1,
        "PATCH",
        "/api/vouchers/12",
        expect.objectContaining({ description: "Revised", totalAmount: "12" }),
      );
      expect(request).toHaveBeenNthCalledWith(
        2,
        hasTransfer ? "PUT" : "POST",
        hasTransfer ? "/api/stock-transfers/19" : "/api/stock-transfers",
        expect.objectContaining({ destinationLocationId: 5 }),
      );
      expect(request).toHaveBeenNthCalledWith(3, "POST", "/api/vouchers/12/finalize", {});
      expect(inputs.setLocation).toHaveBeenCalledWith("/erp/daybook");
    },
  );

  it("keeps an edited transfer optional and avoids navigation during a revision save", async () => {
    setKnownOffline(false);
    const { result, request, inputs, toast } = await mount({
      voucherIdToEdit: 12,
      savingTransferRevisionRef: { current: true },
    });
    await act(async () => {
      await result.current.stockTransferMutation.mutateAsync({ ...data, optional: true });
    });
    expect(request).toHaveBeenNthCalledWith(
      1,
      "PATCH",
      "/api/vouchers/12",
      expect.objectContaining({ optional: true }),
    );
    expect(request).toHaveBeenCalledTimes(2);
    expect(inputs.setLocation).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("reports successful approval, then reports an approval failure", async () => {
    const { result, request, inputs, toast } = await mount();
    await act(async () => {
      await result.current.approveRevisionMutation.mutateAsync(2);
    });
    expect(request).toHaveBeenCalledWith("POST", "/api/stock-transfer-revisions/2/approve", {});
    expect(inputs.setApproveRevisionTarget).toHaveBeenCalledWith(null);
    expect(inputs.setTransferRevisionsExpanded).toHaveBeenCalledWith(true);
    request.mockRejectedValueOnce(new Error("Forbidden"));
    await act(async () => {
      await expect(result.current.approveRevisionMutation.mutateAsync(2)).rejects.toThrow("Forbidden");
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Approval failed", description: "Forbidden" }));
  });

  it("handles import parsing success, refusal and globally handled errors", async () => {
    const { result, toast, inputs } = await mount();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ items: [{ rowNum: 1 }] }));
    const form = new FormData();
    await act(async () => {
      await result.current.importParseMutation.mutateAsync(form);
    });
    expect(fetchSpy).toHaveBeenCalledWith("/api/stock-transfer-import/parse-multi-source", {
      method: "POST",
      body: form,
    });
    expect(inputs.setImportPreview).toHaveBeenCalledWith({ items: [{ rowNum: 1 }] });
    fetchSpy.mockResolvedValueOnce(Response.json({}, { status: 400 }));
    await act(async () => {
      await expect(result.current.importParseMutation.mutateAsync(form)).rejects.toThrow("Failed to parse file");
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Parse error" }));
    toast.mockClear();
    fetchSpy.mockRejectedValueOnce(Object.assign(new Error("Handled"), { _handledGlobally: true }));
    await act(async () => {
      await expect(result.current.importParseMutation.mutateAsync(form)).rejects.toThrow("Handled");
    });
    expect(toast).not.toHaveBeenCalled();
  });

  it("reports validation errors and only clears the import state after a successful import", async () => {
    const { result, request, toast, inputs } = await mount();
    request
      .mockResolvedValueOnce(Response.json({ errors: [] }))
      .mockResolvedValueOnce(Response.json({ errors: ["Bad item"] }));
    await act(async () => {
      await result.current.importValidateMutation.mutateAsync({});
      await result.current.importValidateMutation.mutateAsync({});
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Validation passed" }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Validation issues found" }));
    request.mockRejectedValueOnce(new Error("Invalid"));
    await act(async () => {
      await expect(result.current.importValidateMutation.mutateAsync({})).rejects.toThrow("Invalid");
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Validation error" }));
    request.mockRejectedValueOnce(new Error("Cannot import"));
    await act(async () => {
      await expect(result.current.importMutation.mutateAsync({})).rejects.toThrow("Cannot import");
    });
    expect(inputs.setImportDialogOpen).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Import error" }));
    request.mockResolvedValueOnce(Response.json({ itemsCount: 2 }));
    await act(async () => {
      await result.current.importMutation.mutateAsync({});
    });
    expect(inputs.setImportDialogOpen).toHaveBeenCalledWith(false);
    expect(inputs.setImportFile).toHaveBeenCalledWith(null);
    expect(inputs.setImportNotes).toHaveBeenCalledWith("");
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Import successful" }));
  });
});
