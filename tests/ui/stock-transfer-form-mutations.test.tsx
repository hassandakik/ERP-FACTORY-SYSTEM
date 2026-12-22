/**
 * The stock transfer form's writes: approving a pending revision, the
 * multi-source Excel import (parse, validate, import) and saving a transfer.
 * Saving a new transfer creates its voucher and then the transfer lines; an
 * edit patches the voucher and replaces the lines, and finalizes a draft that
 * is no longer optional. With browser offline mode built in, an offline save
 * submits one transfer with its lines (never a separate voucher header) and an
 * edit waits for the connection.
 *
 * The hook runs against a real React Query client and a real form; the
 * request function and the setters are the hook's own inputs. The offline
 * build flag comes from the environment, so the real modules are re-imported
 * with it set.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StockTransferFormData } from "@/pages/vouchers/stocktransferform/types";
import type { useStockTransferFormMutations as UseMutationsHook } from "@/pages/vouchers/stock-transfer-form/useStockTransferFormMutations";

type HookArgs = Parameters<typeof UseMutationsHook>[0];
type Request = HookArgs["modeApiRequest"];

const company = { id: 4, code: "GC", name: "GC Lshi", active: true, companyType: "erp" as const };
const line = (overrides: Partial<StockTransferFormData["entries"][number]> = {}) => ({
  sourceLocationId: 2,
  sourceLocationName: "Source",
  stockItemId: 7,
  stockItemCode: "A7",
  stockItemName: "Item 7",
  quantity: "5",
  rate: "10",
  ...overrides,
});
const transfer = (overrides: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  voucherDate: new Date(2026, 5, 15),
  destinationLocationId: 8,
  entries: [
    line(),
    line({ stockItemId: 9, quantity: "2", rate: "1.5" }),
    line({ stockItemId: 0 }),
    line({ quantity: "" }),
  ],
  notes: "",
  optional: false,
  ...overrides,
});
const expectedItems = [
  { stockItemId: 7, sourceLocationId: 2, quantity: "5", rate: "10" },
  { stockItemId: 9, sourceLocationId: 2, quantity: "2", rate: "1.5" },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function setup(options: { offlineBuild?: boolean; offline?: boolean; args?: Partial<HookArgs> } = {}) {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", options.offlineBuild ? "1" : "");
  vi.resetModules();
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(options.offline ?? false);
  const { queryClient } = await import("@/lib/queryClient");
  // Imported after the reset so the provider and the hook share one React Query instance.
  const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
  const { useStockTransferFormMutations } =
    await import("@/pages/vouchers/stock-transfer-form/useStockTransferFormMutations");
  const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
  const request = vi.fn<Request>(async (method, url) =>
    method === "POST" && url === "/api/vouchers" ? json({ id: 55 }) : json({ ok: true })
  );
  const toast = vi.fn();
  const fns = {
    setApproveRevisionTarget: vi.fn(),
    setImportDestLocation: vi.fn(),
    setImportDialogOpen: vi.fn(),
    setImportFile: vi.fn(),
    setImportNotes: vi.fn(),
    setImportPreview: vi.fn(),
    setImportValidationResult: vi.fn(),
    setLocation: vi.fn(),
    setTransferRevisionsExpanded: vi.fn(),
  };
  const refs = {
    hydratedVoucherIdRef: { current: 90 as number | null },
    lastKnownTransferIdRef: { current: 9 as number | null },
    savingTransferRevisionRef: { current: false },
  };
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      const form = useForm<StockTransferFormData>({ defaultValues: transfer({ notes: "typed" }) });
      const mutations = useStockTransferFormMutations({
        ...refs,
        ...fns,
        locations: [
          { id: 2, name: "Source" },
          { id: 8, name: "Dest" },
        ],
        modeApiRequest: request,
        modePrefix: "/factory",
        pendingTransferRevisions: [],
        selectedCompany: company,
        stockTransferForm: form,
        stockTransferToEdit: undefined,
        toast,
        voucherIdToEdit: null,
        voucherToEdit: undefined,
        ...options.args,
      });
      return { form, mutations };
    },
    { wrapper }
  );
  return { result, request, toast, fns, refs, invalidate, connectivity };
}

afterEach(async () => {
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("saving a transfer online", () => {
  it("creates the voucher, then its lines, refreshes the books and clears the form", async () => {
    const { result, request, toast, invalidate } = await setup();
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()));
    expect(request.mock.calls[0]).toEqual([
      "POST",
      "/api/vouchers",
      expect.objectContaining({
        companyId: 4,
        voucherType: "Stock Transfer",
        voucherDate: "2026-06-15",
        description: "Stock transfer to Dest",
        totalAmount: "53",
        optional: false,
      }),
    ]);
    expect(request.mock.calls[1]).toEqual([
      "POST",
      "/api/stock-transfers",
      { voucherId: 55, destinationLocationId: 8, notes: "", items: expectedItems },
    ]);
    expect(toast).toHaveBeenCalledWith({ title: "Saved", description: "Stock transfer created successfully" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/stock-transfers/list"] });
    expect(result.current.form.getValues("notes")).toBe("");
    expect(result.current.form.getValues("destinationLocationId")).toBe(0);
  });

  it("names a failed create and leaves errors already shown globally alone", async () => {
    const { result, request, toast } = await setup();
    request.mockRejectedValueOnce(new Error(""));
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Save failed",
      description: "Failed to create stock transfer",
      variant: "destructive",
    });
    toast.mockClear();
    request.mockRejectedValueOnce(Object.assign(new Error("shown"), { _handledGlobally: true }));
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()).catch(() => undefined));
    expect(toast).not.toHaveBeenCalled();
  });

  it("updates an edited transfer, finalizes a draft that is no longer optional and returns to the daybook", async () => {
    const { result, request, toast, fns } = await setup({
      args: { voucherIdToEdit: 90, voucherToEdit: { id: 90, optional: true }, stockTransferToEdit: { id: 9 } },
    });
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer({ notes: " moved " })));
    expect(request.mock.calls).toEqual([
      ["PATCH", "/api/vouchers/90", { voucherDate: "2026-06-15", description: "moved", totalAmount: "53" }],
      ["PUT", "/api/stock-transfers/9", { destinationLocationId: 8, notes: " moved ", items: expectedItems }],
      ["POST", "/api/vouchers/90/finalize", {}],
    ]);
    expect(toast).toHaveBeenCalledWith({ title: "Saved", description: "Stock transfer updated successfully" });
    expect(fns.setLocation).toHaveBeenCalledWith("/factory/daybook");
  });

  it("adds lines to an edited voucher that has none and keeps it optional when asked", async () => {
    const { result, request, toast, fns, refs } = await setup({
      args: { voucherIdToEdit: 90, voucherToEdit: { id: 90, optional: false } },
    });
    refs.savingTransferRevisionRef.current = true;
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer({ optional: true })));
    expect(request.mock.calls).toEqual([
      [
        "PATCH",
        "/api/vouchers/90",
        { voucherDate: "2026-06-15", description: "Stock transfer to Dest", totalAmount: "53", optional: true },
      ],
      ["POST", "/api/stock-transfers", { voucherId: 90, destinationLocationId: 8, notes: "", items: expectedItems }],
    ]);
    // Saving as a revision reports through the revision dialog, not here.
    expect(toast).not.toHaveBeenCalled();
    expect(fns.setLocation).not.toHaveBeenCalled();
    request.mockRejectedValueOnce(new Error(""));
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Save failed",
      description: "Failed to update stock transfer",
      variant: "destructive",
    });
  });
});

describe("saving a transfer while offline", () => {
  it("submits one transfer with its lines and clears the form once it is saved on the device", async () => {
    const { result, request, toast } = await setup({ offlineBuild: true, offline: true });
    request.mockRejectedValueOnce(Object.assign(new Error("OFFLINE_SAVED_ON_DEVICE"), { name: "OfflineQueued" }));
    await act(() =>
      result.current.mutations.stockTransferMutation
        .mutateAsync(transfer({ notes: "night shift" }))
        .catch(() => undefined)
    );
    expect(request.mock.calls).toEqual([
      [
        "POST",
        "/api/stock-transfers",
        {
          destinationLocationId: 8,
          effectiveDate: "2026-06-15",
          notes: "night shift",
          optional: false,
          allowNegativeInventory: false,
          items: expectedItems,
        },
      ],
    ]);
    expect(toast).not.toHaveBeenCalled();
    expect(result.current.form.getValues("notes")).toBe("");
  });

  it("returns the cloud's answer when the transfer went through", async () => {
    const { result, request } = await setup({ offlineBuild: true, offline: true });
    request.mockResolvedValueOnce(json({ id: 77 }));
    let saved: unknown;
    await act(async () => {
      saved = await result.current.mutations.stockTransferMutation.mutateAsync(transfer());
    });
    expect(saved).toEqual({ id: 77 });
  });

  it("asks to reconnect before revising a transfer, and sends nothing", async () => {
    const { result, request, toast } = await setup({
      offlineBuild: true,
      offline: true,
      args: { voucherIdToEdit: 90, voucherToEdit: { id: 90 } },
    });
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()).catch(() => undefined));
    expect(request).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: "Save failed",
      description: "Reconnect to revise a transfer.",
      variant: "destructive",
    });
  });

  it("saves through the normal online path when the offline build is connected", async () => {
    const { result, request } = await setup({ offlineBuild: true, offline: false });
    await act(() => result.current.mutations.stockTransferMutation.mutateAsync(transfer()));
    expect(request.mock.calls.map(([method, url]) => `${method} ${url}`)).toEqual([
      "POST /api/vouchers",
      "POST /api/stock-transfers",
    ]);
  });
});

describe("revision approval", () => {
  it("applies every pending revision, reopens the history and reloads the transfer", async () => {
    const { result, request, toast, fns, refs, invalidate } = await setup({
      args: {
        voucherIdToEdit: 90,
        pendingTransferRevisions: [
          { id: 41, revisionNumber: 1, optional: true, items: [] },
          { id: 42, revisionNumber: 2, optional: true, items: [] },
        ],
      },
    });
    await act(() => result.current.mutations.approveRevisionMutation.mutateAsync(42));
    expect(request).toHaveBeenCalledWith("POST", "/api/stock-transfer-revisions/42/approve", {});
    expect(toast).toHaveBeenCalledWith({ title: "2 revisions approved", description: "Quantities have been updated." });
    expect(fns.setApproveRevisionTarget).toHaveBeenCalledWith(null);
    expect(fns.setTransferRevisionsExpanded).toHaveBeenCalledWith(true);
    expect(refs.hydratedVoucherIdRef.current).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/stock-transfers", 9, "revisions"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/stock-transfers", 90] });
  });

  it("reports a single approval and a failed one", async () => {
    const { result, request, toast } = await setup();
    await act(() => result.current.mutations.approveRevisionMutation.mutateAsync(41));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Revision approved",
      description: "Quantities have been updated.",
    });
    request.mockRejectedValueOnce(new Error("Revision already applied"));
    await act(() => result.current.mutations.approveRevisionMutation.mutateAsync(41).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Approval failed",
      description: "Revision already applied",
      variant: "destructive",
    });
  });
});

describe("multi-source Excel import", () => {
  it("parses the uploaded file and shows how many items it found", async () => {
    const { result, toast, fns } = await setup();
    const preview = { items: [{ code: "A7" }, { code: "B9" }] };
    const upload = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json(preview));
    const file = new FormData();
    await act(() => result.current.mutations.importParseMutation.mutateAsync(file));
    expect(upload).toHaveBeenCalledWith("/api/stock-transfer-import/parse-multi-source", {
      method: "POST",
      body: file,
    });
    expect(fns.setImportPreview).toHaveBeenCalledWith(preview);
    expect(fns.setImportValidationResult).toHaveBeenCalledWith(null);
    expect(toast).toHaveBeenCalledWith({
      title: "File parsed successfully",
      description: "Found 2 item(s). Click Validate to check the data.",
    });
  });

  it("shows the server's reason for an unreadable file, or a generic one", async () => {
    const { result, toast, fns } = await setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ message: "Missing Qty column" }, 400))
      .mockResolvedValueOnce(json({}, 400));
    await act(() => result.current.mutations.importParseMutation.mutateAsync(new FormData()).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Parse error",
      description: "Missing Qty column",
      variant: "destructive",
    });
    await act(() => result.current.mutations.importParseMutation.mutateAsync(new FormData()).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Parse error",
      description: "Failed to parse file",
      variant: "destructive",
    });
    expect(fns.setImportPreview).not.toHaveBeenCalled();
  });

  it("validates the parsed rows and counts the issues found", async () => {
    const { result, request, toast, fns } = await setup();
    request.mockResolvedValueOnce(json({ errors: [] })).mockResolvedValueOnce(json({ errors: ["row 2", "row 5"] }));
    await act(() => result.current.mutations.importValidateMutation.mutateAsync({ rows: 2 }));
    expect(request).toHaveBeenCalledWith("POST", "/api/stock-transfer-import/validate-multi-source", { rows: 2 });
    expect(toast).toHaveBeenLastCalledWith({
      title: "Validation passed",
      description: "All items validated successfully. You can now import the data.",
    });
    await act(() => result.current.mutations.importValidateMutation.mutateAsync({ rows: 2 }));
    expect(fns.setImportValidationResult).toHaveBeenLastCalledWith({ errors: ["row 2", "row 5"] });
    expect(toast).toHaveBeenLastCalledWith({
      title: "Validation issues found",
      description: "Found 2 issue(s). Please review before importing.",
      variant: "destructive",
    });
    request.mockRejectedValueOnce(new Error("Validation service down"));
    await act(() => result.current.mutations.importValidateMutation.mutateAsync({}).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Validation error",
      description: "Validation service down",
      variant: "destructive",
    });
  });

  it("imports the validated rows, refreshes stock and closes the dialog", async () => {
    const { result, request, toast, fns, invalidate } = await setup();
    request.mockResolvedValueOnce(json({ itemsCount: 12 }));
    await act(() => result.current.mutations.importMutation.mutateAsync({ rows: 12 }));
    expect(request).toHaveBeenCalledWith("POST", "/api/stock-transfer-import/import-multi-source", { rows: 12 });
    expect(toast).toHaveBeenCalledWith({
      title: "Import successful",
      description: "12 items transferred successfully.",
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["/api/inventory-by-location"] });
    expect(fns.setImportDialogOpen).toHaveBeenCalledWith(false);
    expect(fns.setImportFile).toHaveBeenCalledWith(null);
    expect(fns.setImportPreview).toHaveBeenCalledWith(null);
    expect(fns.setImportDestLocation).toHaveBeenCalledWith("");
    expect(fns.setImportNotes).toHaveBeenCalledWith("");
  });

  it("reports a failed import unless it was already shown globally", async () => {
    const { result, request, toast, fns } = await setup();
    request.mockRejectedValueOnce(new Error("Stock changed since validation"));
    await act(() => result.current.mutations.importMutation.mutateAsync({}).catch(() => undefined));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Import error",
      description: "Stock changed since validation",
      variant: "destructive",
    });
    toast.mockClear();
    request.mockRejectedValueOnce(Object.assign(new Error("shown"), { _handledGlobally: true }));
    await act(() => result.current.mutations.importMutation.mutateAsync({}).catch(() => undefined));
    await waitFor(() => expect(result.current.mutations.importMutation.isError).toBe(true));
    expect(toast).not.toHaveBeenCalled();
    expect(fns.setImportDialogOpen).not.toHaveBeenCalled();
  });
});
