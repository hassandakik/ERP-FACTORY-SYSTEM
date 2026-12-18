import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { useFactoryProformasPricingImport } from "@/pages/factory/factoryproformas/useFactoryProformasPricingImport";
import * as excel from "@/lib/excelHelper";

type Input = Parameters<typeof useFactoryProformasPricingImport>[0];
type ImportLine = { articleCode: string; productName: string; quantity: string; pricePerBale: string };

function mount(customerId: number | null = 5, initialName = "") {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const request = vi.fn(async (_method: string, _path: string, _body?: unknown) => Response.json({}));
  const toast = vi.fn();
  const invalidate = vi.fn(async () => undefined);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => {
      const [excelImportName, setExcelImportName] = useState(initialName);
      const [destination, setExcelImportDestination] = useState("Mali");
      const [errors, setExcelImportErrors] = useState<string[]>([]);
      const [lines, setExcelImportLines] = useState<ImportLine[]>([]);
      const [loading, setExcelImportLoading] = useState(false);
      const [open, setIsExcelImportOpen] = useState(true);
      const input = {
        customerId,
        excelImportName,
        invalidateCustomerProformas: invalidate,
        modeApiRequest: request,
        setExcelImportDestination,
        setExcelImportErrors,
        setExcelImportLines,
        setExcelImportLoading,
        setExcelImportName,
        setIsExcelImportOpen,
        toast,
      } satisfies Input;
      return { ...useFactoryProformasPricingImport(input), excelImportName, destination, errors, lines, loading, open };
    },
    { wrapper },
  );
  return { ...hook, request, toast, invalidate };
}

const csv = (name: string, content: string) => new File([content], name, { type: "text/csv" });
const payload = { customerId: 5, name: "PF", destination: "Mali", isActive: true, lines: [] };

describe("factory proforma spreadsheet and price operations", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("validates individual CSV rows, defaults missing prices to zero and suggests a name", async () => {
    const { result } = mount();
    const file = csv(
      "mali-special.csv",
      "SKU,Description,Bales,Rate\nA,Shirts,3,12\nB,Jeans,2,\n,No code,1,8\nC,,2,8\n,,4,8\nD,Coat,0,5\nE,Hat,n/a,5",
    );
    await act(async () => result.current.handleExcelFile(file));
    expect(result.current.lines).toEqual([
      { articleCode: "A", productName: "Shirts", quantity: "3", pricePerBale: "12" },
      { articleCode: "B", productName: "Jeans", quantity: "2", pricePerBale: "0" },
    ]);
    expect(result.current.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Missing article code — skipped"),
        expect.stringContaining("Missing product name"),
        expect.stringContaining("Missing article code and product name"),
        expect.stringContaining('Invalid quantity "0"'),
        expect.stringContaining('Invalid quantity "n/a"'),
      ]),
    );
    expect(result.current.excelImportName).toBe("mali special");
    expect(result.current.loading).toBe(false);
  });

  it("preserves an entered import name and reports an empty, invalid or unreadable file", async () => {
    const { result } = mount(5, "Owner name");
    await act(async () =>
      result.current.handleExcelFile(csv("file.csv", "Article Code,Product Name,Quantity\nA,Shirt,2")),
    );
    expect(result.current.excelImportName).toBe("Owner name");
    await act(async () =>
      result.current.handleExcelFile(csv("invalid.csv", "Article Code,Product Name,Quantity\nA,Shirt,-2")),
    );
    expect(result.current.errors).toEqual(expect.arrayContaining([expect.stringContaining("No valid rows found")]));
    expect(result.current.lines).toEqual([]);
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Empty");
    const empty = new File([await workbook.xlsx.writeBuffer()], "empty.xlsx");
    await act(async () => result.current.handleExcelFile(empty));
    expect(result.current.errors).toEqual(["The sheet appears to be empty"]);
    await act(async () => result.current.handleExcelFile(csv("empty.csv", "")));
    expect(result.current.errors[0]).toContain("Failed to read file");
    expect(result.current.loading).toBe(false);
  });

  it("exports a real three-row template and clears the form only after a successful bulk import", async () => {
    const { result, request, toast, invalidate } = mount();
    const write = vi.spyOn(excel, "writeFile").mockResolvedValue(undefined);
    await act(async () => result.current.downloadProformaTemplate());
    expect(write).toHaveBeenCalledWith(expect.anything(), "proforma_template.xlsx");
    const workbook = write.mock.calls[0][0];
    expect(workbook.getWorksheet("Proforma")?.rowCount).toBe(4);
    request.mockResolvedValueOnce(Response.json({ message: "Invalid destination" }, { status: 400 }));
    await act(async () => {
      await expect(result.current.bulkImportMutation.mutateAsync(payload)).rejects.toThrow("Invalid destination");
    });
    expect(result.current.open).toBe(true);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Import failed" }));
    request.mockResolvedValueOnce(Response.json({ id: 42 }));
    await act(async () => {
      await result.current.bulkImportMutation.mutateAsync(payload);
    });
    expect(result.current.open).toBe(false);
    expect(result.current.destination).toBe("");
    expect(result.current.lines).toEqual([]);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("distinguishes applied, already-current and missing agreed prices", async () => {
    const { result, request, toast } = mount();
    for (const [updated, unchanged, title] of [
      [2, 0, "Saved Agreed Prices Applied"],
      [0, 1, "Saved Agreed Prices Already Current"],
      [0, 0, "No Matching Saved Agreed Prices"],
    ] as const) {
      request.mockResolvedValueOnce(Response.json({ updated, unchanged, skipped: 1, fixed: 0, destination: "Mali" }));
      await act(async () => {
        await result.current.applyAgreedPricesMutation.mutateAsync(9);
      });
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title }));
    }
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/9/apply-agreed-prices", {});
    for (const saved of [1, 2]) {
      request.mockResolvedValueOnce(Response.json({ saved, destination: "Mali" }));
      await act(async () => {
        await result.current.saveAgreedPricesMutation.mutateAsync(9);
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining(saved === 1 ? "1 price saved" : "2 prices saved"),
        }),
      );
    }
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-price-lists/5/from-proforma/9", {});
  });

  it("uses the corresponding catalog/production pricing endpoints and reports skipped lines", async () => {
    const { result, request, toast } = mount();
    for (const skipped of [0, 2]) {
      request.mockResolvedValueOnce(Response.json({ updated: 3, skipped }));
      await act(async () => {
        await result.current.applyCatalogPricesMutation.mutateAsync(9);
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Selling Prices Applied",
          description: expect.stringContaining(skipped ? "2 skipped" : "with selling prices"),
        }),
      );
      request.mockResolvedValueOnce(Response.json({ updated: 3, skipped }));
      await act(async () => {
        await result.current.applyProductionPricesMutation.mutateAsync(9);
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Production Prices Applied",
          description: expect.stringContaining(skipped ? "2 skipped" : "with production prices"),
        }),
      );
    }
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/9/apply-catalog-prices", {});
    expect(request).toHaveBeenCalledWith("POST", "/api/factory/customer-proformas/9/apply-production-prices", {});
  });

  it("blocks saving prices without a customer and avoids duplicate global errors", async () => {
    const { result, request, toast } = mount(null);
    await act(async () => {
      await expect(result.current.saveAgreedPricesMutation.mutateAsync(9)).rejects.toThrow("No customer selected");
    });
    expect(request).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Save failed" }));
    toast.mockClear();
    for (const mutation of [
      result.current.applyAgreedPricesMutation,
      result.current.applyCatalogPricesMutation,
      result.current.applyProductionPricesMutation,
    ]) {
      request.mockRejectedValueOnce(new Error("Denied"));
      await act(async () => {
        await expect(mutation.mutateAsync(9)).rejects.toThrow("Denied");
      });
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Update failed", description: "Denied" }));
      toast.mockClear();
      request.mockRejectedValueOnce(Object.assign(new Error("Handled"), { _handledGlobally: true }));
      await act(async () => {
        await expect(mutation.mutateAsync(9)).rejects.toThrow("Handled");
      });
      expect(toast).not.toHaveBeenCalled();
    }
  });
});
