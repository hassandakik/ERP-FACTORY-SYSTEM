import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { populateNetPositionWorkbook } from "../shared/netPositionWorkbook";
import { defined } from "@shared/defined";

describe("linked Net Position workbook", () => {
  it("preserves signed account balances, saved group order and formula links", async () => {
    const wb = populateNetPositionWorkbook(new ExcelJS.Workbook(), {
      companyName: "Example",
      periodLabel: "As of 2026-12-07",
      forUs: [
        { id: 1, name: "Cash", code: "C", category: "Cash", value: 100 },
        { id: 2, name: "Contra", code: "X", category: "Cash", value: -12.5 },
        { id: 3, name: "Bank", code: "B", category: "Bank", value: 50 },
      ],
      onUs: [{ name: "Supplier", code: "S", category: "Payables", value: 25 }],
      forUsTotal: 137.5,
      onUsTotal: 25,
      equityContribution: -5,
      layout: [
        { key: "g:1", type: "group", name: "Funds", parentKey: null, order: 2 },
        { key: "g:2", type: "group", name: "Funds", parentKey: null, order: 1 },
        { key: "ledger:1", type: "ledger", name: null, parentKey: "g:1", order: 1 },
        { key: "ledger:2", type: "ledger", name: null, parentKey: "g:1", order: 2 },
        { key: "ledger:3", type: "ledger", name: null, parentKey: "g:2", order: 1 },
      ],
    });
    expect(wb.calcProperties.fullCalcOnLoad).toBe(true);
    const saved = new ExcelJS.Workbook();
    await saved.xlsx.load(await wb.xlsx.writeBuffer());
    const overview = defined(saved.getWorksheet("Overview"), '"Overview" worksheet');
    const detail = defined(saved.getWorksheet("Detailed"), '"Detailed" worksheet');
    expect(overview.getCell("A9").value).toBe("Funds");
    expect(overview.getCell("A10").value).toBe("Funds");
    expect(overview.getCell("B9").value).toMatchObject({
      formula: expect.stringContaining("NPAssets[Group ID],1"),
      result: 50,
    });
    expect(overview.getCell("B10").value).toMatchObject({
      formula: expect.stringContaining("NPAssets[Group ID],2"),
      result: 87.5,
    });
    expect(overview.getCell("B6").value).toMatchObject({ result: 107.5 });
    expect(detail.getCell("E4").value).toMatchObject({
      formula: 'ROUND(SUMIFS(NPAssets[Balance USD],NPAssets[Include],"Yes",NPAssets[Account],"<>"),2)',
      result: 137.5,
    });
    expect(detail.getCell("M4").value).toMatchObject({
      formula: expect.stringContaining("NPLiabilities[Balance USD]"),
      result: 25,
    });
    expect(detail.getCell("E6").value).toMatchObject({ result: 107.5 });
    expect(detail.getTable("NPAssets")).toBeDefined();
    expect(detail.getTable("NPLiabilities")).toBeDefined();
    expect(detail.getCell("A14").value).toBe("Bank");
    expect(detail.getCell("A16").value).toBe("Contra");
    expect(detail.getCell("E16").value).toBe(-12.5);
    expect(detail.getCell("I14").value).toBe("Supplier");
    expect(detail.getCell("F16").dataValidation.type).toBe("list");
  });

  it("keeps an empty side and discloses differences from the source total", () => {
    const wb = populateNetPositionWorkbook(new ExcelJS.Workbook(), {
      companyName: "Example",
      periodLabel: "Current",
      forUs: [],
      onUs: [{ name: "Loan", code: "L", category: "Loan", value: 10 }],
      forUsTotal: 0,
      onUsTotal: 12,
    });
    const detail = defined(wb.getWorksheet("Detailed"), '"Detailed" worksheet');
    expect(detail.getTable("NPAssets")).toBeDefined();
    // ExcelJS does not keep a cached result of 0, so an absent result means 0.
    expect(detail.getCell("E4").value).toMatchObject({ formula: expect.stringContaining("NPAssets[Balance USD]") });
    expect(detail.getCell("E4").result ?? 0).toBe(0);
    expect(detail.getCell("M4").value).toMatchObject({ result: 12 });
    expect(detail.getCell("E6").value).toMatchObject({ result: -12 });
    expect(defined(wb.getWorksheet("Overview"), '"Overview" worksheet').getCell("D10").value).toBe(
      "Source reconciliation (not an account)"
    );
  });
});
