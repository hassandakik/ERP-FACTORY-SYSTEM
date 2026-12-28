import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { newDraft, setQuantity } from "@/pages/location-inventory/mhd/mhdDraftStorage";
import { changeLine, review, suggestion, proformaBook } from "@/pages/location-inventory/mhd/mhdOrder";
import { useFactoryProformasPricingImport } from "@/pages/factory/factory-proformas/useFactoryProformasPricingImport";

const product = { articleCode: "0012", name: "Adult Jogger 40KG", active: true, code: "F001", companyId: 9 };
const line = { stockItemId: 1, stockItemCode: "EG12", stockItemName: "Jogger" };
const aliases = { 1: ["EG12", "0012"] };
const draft = setQuantity(newDraft(), line, 12);
describe("MHD Factory orders", () => {
  it("computes coverage across companies and refuses incomplete access", () => {
    const m = {
      sold: 30,
      gross: 30,
      stock: 5,
      otw: 9,
      revenue: 1500,
      average: 50,
      high: 55,
      low: 45,
      first: "2026-01-01",
    };
    const view = {
      start: "2026-01-01",
      end: "2026-01-30",
      label: "Jan",
      companies: [
        { id: 1, name: "A" },
        { id: 2, name: "B" },
      ],
      data: { sourceCompanyId: 1, items: { 1: { 1: 1, 2: 2 } }, performance: { 1: m, 2: { ...m, sold: 11 } } },
    };
    expect(suggestion(view, 1, 60)?.qty).toBe(54);
    expect(suggestion(view, 1, 1)?.qty).toBe(0);
    expect(suggestion(view, 1, 31)?.qty).toBe(15);
    expect(suggestion(view, 2, 60)).toBeNull();
    expect(
      suggestion({ ...view, data: { ...view.data, performance: { 1: m, 2: { ...m, otw: null } } } }, 1, 60)
    ).toBeNull();
  });
  it("blocks duplicates, ambiguous matches and missing codes", async () => {
    const two = setQuantity(draft, { ...line, stockItemId: 2, stockItemCode: "F001" }, 1);
    const rows = review(two, [product], aliases);
    expect(rows.map((r) => r.issue)).toEqual(["Duplicate article", "Duplicate article"]);
    await expect(proformaBook(rows)).rejects.toThrow();
    const blank = changeLine(draft, draft.lines[1], { stockItemCode: " " });
    expect(review(blank, [product], {})[0].issue).toBe("Choose article");
    expect(review(draft, [product, { ...product }], aliases)[0].issue).toBe("Multiple matches");
  });
  it("exports unmatched ERP items and manual codes alongside Factory matches", async () => {
    const two = setQuantity(draft, { ...line, stockItemId: 2, stockItemCode: "F001" }, 1);
    for (const article of [undefined, "0099"]) {
      const order = changeLine(two, two.lines[1], { article });
      const book = await proformaBook(review(order, [product], { 1: ["EG12"], 2: ["F001"] }));
      const sheet = book.worksheets[0];
      const first = sheet.getRow(2).values;
      const second = sheet.getRow(3).values;
      if (!Array.isArray(first) || !Array.isArray(second)) throw new Error("Expected indexed rows");
      expect(first.slice(1)).toEqual([article ?? "EG12", line.stockItemName, 12]);
      expect(second.slice(1)).toEqual(["0012", product.name, 1]);
    }
  });
  it("ignores old price overrides when reviewing saved drafts", async () => {
    const saved = changeLine(draft, draft.lines[1], { price: "20" });
    const book = await proformaBook(review(saved, [product], aliases));
    const row = book.worksheets[0].getRow(2).values;
    if (!Array.isArray(row)) throw new Error("Expected an indexed spreadsheet row");
    expect(row.slice(1)).toEqual(["0012", product.name, 12]);
  });
  it("round trips the generated XLSX through the genuine Factory upload handler", async () => {
    const book = await proformaBook(review(draft, [product], aliases));
    expect(book.worksheets.map((s) => s.name)).toEqual(["Proforma"]);
    const row = book.worksheets[0].getRow(1).values;
    if (!Array.isArray(row)) throw new Error("Expected an indexed spreadsheet row");
    expect(row.slice(1)).toEqual(["Article Code", "Product Name", "Quantity"]);
    const bytes = await book.xlsx.writeBuffer();
    const file = new File([bytes], "Order.xlsx");
    const setExcelImportLines = vi.fn(),
      setExcelImportErrors = vi.fn();
    const client = new QueryClient();
    const { result } = renderHook(
      () =>
        useFactoryProformasPricingImport({
          customerId: 1,
          excelImportName: "Order",
          invalidateCustomerProformas: vi.fn(),
          modeApiRequest: vi.fn(),
          setExcelImportDestination: vi.fn(),
          setExcelImportErrors,
          setExcelImportLines,
          setExcelImportLoading: vi.fn(),
          setExcelImportName: vi.fn(),
          setIsExcelImportOpen: vi.fn(),
          toast: vi.fn(),
        }),
      { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
    );
    await result.current.handleExcelFile(file);
    expect(setExcelImportErrors).toHaveBeenLastCalledWith([]);
    expect(setExcelImportLines).toHaveBeenLastCalledWith([
      { articleCode: "0012", productName: product.name, quantity: "12", pricePerBale: "0" },
    ]);
  });
});
