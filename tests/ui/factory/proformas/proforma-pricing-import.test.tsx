/**
 * Factory proformas: importing a proforma from Excel, the downloadable
 * template, and the price actions on an existing proforma (save its prices as
 * the customer's agreed prices, apply agreed, selling or production prices).
 *
 * The hook runs against a real React Query client with real workbooks built by
 * the app's own Excel helper; the request function and the dialog state are
 * the hook's own inputs.
 */
import React, { useState } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as excelHelper from "@/lib/excelHelper";
import { queryClient as appQueryClient } from "@/lib/queryClient";
import { useFactoryProformasPricingImport } from "@/pages/factory/factoryproformas/useFactoryProformasPricingImport";

type Params = Parameters<typeof useFactoryProformasPricingImport>[0];
type Line = { articleCode: string; productName: string; quantity: string; pricePerBale: string };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** A real .xlsx file with one sheet holding `rows` (or no sheet at all). */
async function workbookFile(name: string, rows: Array<Record<string, unknown>> | null) {
  const workbook = excelHelper.utils.book_new();
  if (rows) excelHelper.utils.book_append_sheet(workbook, excelHelper.utils.json_to_sheet(rows), "Proforma");
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer], name);
}

function renderImport(overrides: Partial<Params> = {}) {
  const request = vi.fn<Params["modeApiRequest"]>(async () => json({}));
  const toast = vi.fn();
  const invalidateCustomerProformas = vi.fn(async () => undefined);
  const setIsExcelImportOpen = vi.fn();
  const setExcelImportDestination = vi.fn();
  const loading: boolean[] = [];
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      const [name, setName] = useState("");
      const [lines, setLines] = useState<Line[]>([]);
      const [errors, setErrors] = useState<string[]>([]);
      const actions = useFactoryProformasPricingImport({
        customerId: 31,
        excelImportName: name,
        invalidateCustomerProformas,
        modeApiRequest: request,
        setExcelImportDestination,
        setExcelImportErrors: setErrors,
        setExcelImportLines: setLines,
        setExcelImportLoading: (value) => loading.push(value === true),
        setExcelImportName: setName,
        setIsExcelImportOpen,
        toast,
        ...overrides,
      });
      return { actions, name, lines, errors, setName };
    },
    { wrapper }
  );
  return { result, request, toast, invalidateCustomerProformas, setIsExcelImportOpen, loading };
}

afterEach(() => vi.restoreAllMocks());

describe("reading a proforma from Excel", () => {
  it("reads the lines under any common column name and names the proforma after the file", async () => {
    const { result, loading } = renderImport();
    const file = await workbookFile("Kasama_june-order.xlsx", [
      { sku: "A001", item_name: "Mixed Cotton", QTY: 50, "Unit-Price": 45 },
      { sku: "B002", item_name: "White Cotton", QTY: "12.7", "Unit-Price": "" },
    ]);
    await act(() => result.current.actions.handleExcelFile(file));
    expect(result.current.lines).toEqual([
      { articleCode: "A001", productName: "Mixed Cotton", quantity: "50", pricePerBale: "45" },
      { articleCode: "B002", productName: "White Cotton", quantity: "12", pricePerBale: "0" },
    ]);
    expect(result.current.errors).toEqual([]);
    expect(result.current.name).toBe("Kasama june order");
    expect(loading).toEqual([true, false]);
  });

  it("skips incomplete rows with a reason per spreadsheet row and keeps a name already typed", async () => {
    const { result } = renderImport();
    act(() => result.current.setName("Typed name"));
    const file = await workbookFile("order.xlsx", [
      { Code: "A1", Name: "Good", Qty: 3, Price: 10 },
      { Code: "", Name: "", Qty: 1, Price: 10 },
      { Code: "", Name: "No code", Qty: 1, Price: 10 },
      { Code: "A4", Name: "", Qty: 1, Price: 10 },
      { Code: "A5", Name: "Zero", Qty: 0, Price: 10 },
      { Code: "A6", Name: "Words", Qty: "many", Price: 10 },
    ]);
    await act(() => result.current.actions.handleExcelFile(file));
    expect(result.current.lines).toEqual([
      { articleCode: "A1", productName: "Good", quantity: "3", pricePerBale: "10" },
    ]);
    expect(result.current.errors).toEqual([
      "Row 3: Missing article code and product name — skipped",
      "Row 4: Missing article code — skipped",
      "Row 5: Missing product name — skipped",
      'Row 6: Invalid quantity "0" — skipped',
      'Row 7: Invalid quantity "many" — skipped',
    ]);
    expect(result.current.name).toBe("Typed name");
  });

  it("explains a file without a sheet, an empty sheet, a sheet without valid rows and an unreadable file", async () => {
    const { result, loading } = renderImport();
    const noSheet = await workbookFile("none.xlsx", null);
    await act(() => result.current.actions.handleExcelFile(noSheet));
    expect(result.current.errors).toEqual(["No sheets found in this file"]);
    const emptySheet = await workbookFile("empty.xlsx", []);
    await act(() => result.current.actions.handleExcelFile(emptySheet));
    expect(result.current.errors).toEqual(["The sheet appears to be empty"]);
    const noValidRow = await workbookFile("bad.xlsx", [{ Code: "A1", Name: "x", Qty: -1 }]);
    await act(() => result.current.actions.handleExcelFile(noValidRow));
    expect(result.current.errors).toEqual([
      'Row 2: Invalid quantity "-1" — skipped',
      "No valid rows found. Check that columns are named: Article Code, Product Name, Quantity, Price Per Bale",
    ]);
    await act(() => result.current.actions.handleExcelFile(new File(["not a workbook"], "notes.xlsx")));
    expect(result.current.errors).toHaveLength(1);
    expect(result.current.errors[0]).toMatch(/^Failed to read file: /);
    expect(result.current.lines).toEqual([]);
    expect(loading.filter((value) => !value)).toHaveLength(4);
  });

  it("offers a template with the expected columns and sample lines", async () => {
    const save = vi.spyOn(excelHelper, "writeFile").mockResolvedValue(undefined);
    const { result } = renderImport();
    await act(() => result.current.actions.downloadProformaTemplate());
    const [workbook, filename] = save.mock.calls[0] ?? [];
    expect(filename).toBe("proforma_template.xlsx");
    const sheet = workbook?.getWorksheet("Proforma");
    expect(sheet ? excelHelper.utils.sheet_to_json(sheet) : []).toEqual([
      { "Article Code": "A001", "Product Name": "Mixed Cotton Bales", Quantity: 50, "Price Per Bale": 45 },
      { "Article Code": "A002", "Product Name": "White Cotton Bales", Quantity: 30, "Price Per Bale": 52.5 },
      { "Article Code": "B001", "Product Name": "Polyester Mix Bales", Quantity: 20, "Price Per Bale": 38 },
    ]);
  });
});

describe("creating the imported proforma", () => {
  const body = { customerId: 31, name: "June", destination: "Kasama", isActive: true, lines: [{ articleCode: "A1" }] };

  it("creates it, refreshes the proformas and closes the import", async () => {
    const { result, request, toast, invalidateCustomerProformas, setIsExcelImportOpen } = renderImport();
    await act(() => result.current.actions.bulkImportMutation.mutateAsync(body));
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/bulk", body);
    expect(toast).toHaveBeenCalledWith({ title: "Proforma created", description: "Excel data imported successfully" });
    expect(invalidateCustomerProformas).toHaveBeenCalled();
    expect(setIsExcelImportOpen).toHaveBeenCalledWith(false);
    expect(result.current.lines).toEqual([]);
  });

  it("shows the server's refusal, and nothing for an error already shown", async () => {
    const { result, request, toast, setIsExcelImportOpen } = renderImport();
    request.mockResolvedValueOnce(json({ message: "Duplicate proforma name" }, 409));
    await act(() => result.current.actions.bulkImportMutation.mutateAsync(body).catch(() => undefined));
    expect(toast).toHaveBeenCalledWith({
      title: "Import failed",
      description: "Duplicate proforma name",
      variant: "destructive",
    });
    toast.mockClear();
    request.mockRejectedValueOnce(Object.assign(new Error("Session expired"), { _handledGlobally: true }));
    await act(() => result.current.actions.bulkImportMutation.mutateAsync(body).catch(() => undefined));
    expect(toast).not.toHaveBeenCalled();
    expect(setIsExcelImportOpen).not.toHaveBeenCalled();
  });
});

describe("price actions on a proforma", () => {
  it("saves a proforma's prices as the customer's agreed prices for its destination", async () => {
    const invalidate = vi.spyOn(appQueryClient, "invalidateQueries").mockResolvedValue(undefined);
    const { result, request, toast } = renderImport();
    request.mockResolvedValueOnce(json({ saved: 1, destination: "Kasama" }));
    await act(() => result.current.actions.saveAgreedPricesMutation.mutateAsync(7));
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-price-lists/31/from-proforma/7", {});
    expect(toast).toHaveBeenLastCalledWith({
      title: "Agreed prices saved",
      description: "1 price saved for destination Kasama. Existing proformas were not changed.",
    });
    expect(invalidate).toHaveBeenCalledWith({ predicate: expect.any(Function) });
    request.mockResolvedValueOnce(json({ saved: 3, destination: "Mpika" }));
    await act(() => result.current.actions.saveAgreedPricesMutation.mutateAsync(7));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Agreed prices saved",
      description: "3 prices saved for destination Mpika. Existing proformas were not changed.",
    });
  });

  it("needs a customer before saving agreed prices", async () => {
    const { result, request, toast } = renderImport({ customerId: null });
    await act(() => result.current.actions.saveAgreedPricesMutation.mutateAsync(7).catch(() => undefined));
    expect(request).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: "Save failed",
      description: "No customer selected",
      variant: "destructive",
    });
  });

  it.each([
    [
      { updated: 2, unchanged: 1, skipped: 0, fixed: 1 },
      "Saved Agreed Prices Applied",
      "3 matched for Kasama. 2 updated, 1 already current, 0 without saved prices, 1 locked.",
    ],
    [
      { updated: 0, unchanged: 4, skipped: 1, fixed: 0 },
      "Saved Agreed Prices Already Current",
      "4 matched for Kasama. 0 updated, 4 already current, 1 without saved prices, 0 locked.",
    ],
    [
      { updated: 0, unchanged: 0, skipped: 5, fixed: 0 },
      "No Matching Saved Agreed Prices",
      "0 matched for Kasama. 0 updated, 0 already current, 5 without saved prices, 0 locked.",
    ],
  ])("applies the agreed prices and says what changed (%o)", async (counts, title, description) => {
    const { result, request, toast, invalidateCustomerProformas } = renderImport();
    request.mockResolvedValueOnce(json({ ...counts, destination: "Kasama" }));
    await act(() => result.current.actions.applyAgreedPricesMutation.mutateAsync(7));
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/7/apply-agreed-prices", {});
    expect(toast).toHaveBeenCalledWith({ title, description });
    expect(invalidateCustomerProformas).toHaveBeenCalled();
  });

  it("applies selling and production prices and counts lines without a price", async () => {
    const { result, request, toast } = renderImport();
    request
      .mockResolvedValueOnce(json({ updated: 4, skipped: 0 }))
      .mockResolvedValueOnce(json({ updated: 2, skipped: 1 }))
      .mockResolvedValueOnce(json({ updated: 3, skipped: 0 }))
      .mockResolvedValueOnce(json({ updated: 1, skipped: 2 }));
    await act(() => result.current.actions.applyCatalogPricesMutation.mutateAsync(7));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Selling Prices Applied",
      description: "4 line(s) updated with selling prices",
    });
    await act(() => result.current.actions.applyCatalogPricesMutation.mutateAsync(7));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Selling Prices Applied",
      description: "2 line(s) updated, 1 skipped (no selling price)",
    });
    await act(() => result.current.actions.applyProductionPricesMutation.mutateAsync(7));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Production Prices Applied",
      description: "3 line(s) updated with production prices",
    });
    await act(() => result.current.actions.applyProductionPricesMutation.mutateAsync(7));
    expect(toast).toHaveBeenLastCalledWith({
      title: "Production Prices Applied",
      description: "1 line(s) updated, 2 skipped (no production price)",
    });
    expect(request.mock.calls.map(([, url]) => url)).toEqual([
      "/api/factory/customer-proformas/7/apply-catalog-prices",
      "/api/factory/customer-proformas/7/apply-catalog-prices",
      "/api/factory/customer-proformas/7/apply-production-prices",
      "/api/factory/customer-proformas/7/apply-production-prices",
    ]);
  });

  it("reports a failed price action unless it was already shown", async () => {
    const { result, request, toast } = renderImport();
    const actions = () => [
      result.current.actions.saveAgreedPricesMutation,
      result.current.actions.applyAgreedPricesMutation,
      result.current.actions.applyCatalogPricesMutation,
      result.current.actions.applyProductionPricesMutation,
    ];
    for (const mutation of actions()) {
      request.mockRejectedValueOnce(new Error("Proforma is locked"));
      await act(() => mutation.mutateAsync(7).catch(() => undefined));
    }
    expect(toast.mock.calls.map(([call]) => [call.title, call.description])).toEqual([
      ["Save failed", "Proforma is locked"],
      ["Update failed", "Proforma is locked"],
      ["Update failed", "Proforma is locked"],
      ["Update failed", "Proforma is locked"],
    ]);
    toast.mockClear();
    for (const mutation of actions()) {
      request.mockRejectedValueOnce(Object.assign(new Error("shown"), { _handledGlobally: true }));
      await act(() => mutation.mutateAsync(7).catch(() => undefined));
    }
    await waitFor(() => expect(result.current.actions.applyProductionPricesMutation.isError).toBe(true));
    expect(toast).not.toHaveBeenCalled();
  });
});
