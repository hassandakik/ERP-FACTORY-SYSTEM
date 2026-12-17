import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { generateGroupNetPositionExcel } from "../server/helpers/generateGroupNetPositionExcel";
import type { GroupNetPositionSnapshot } from "../server/helpers/groupNetPosition";
import { defined } from "@shared/defined";

describe("Group Net Position Excel", () => {
  it("builds summary, side detail, and per-company sheets", async () => {
    const snapshot: GroupNetPositionSnapshot = {
      asOfDate: "2026-09-09",
      companyCount: 2,
      excludedCompanyTypes: ["properties", "factory", "factory_v2", "supplier_partner"],
      totals: {
        forUsTotal: 180,
        onUsTotal: 70,
        sideNetPosition: 110,
        netAdjustments: 0,
        netPosition: 110,
      },
      // Wave 13: paired elimination (the snapshot type gained pairs and differences).
      intercompany: {
        mode: "paired-elimination",
        additionalElimination: 0,
        pairs: [],
        differences: [
          {
            label: "Intercompany difference: unmatched receivable",
            value: 60,
            category: "Intercompany difference",
            side: "forUs",
          },
          {
            label: "Intercompany difference: unmatched payable",
            value: 25,
            category: "Intercompany difference",
            side: "onUs",
          },
        ],
        note: "Intercompany balances are eliminated in pairs.",
      },
      companies: [
        {
          companyId: 1,
          companyCode: "A",
          companyName: "Alpha & Co.",
          companyType: "erp",
          forUsTotal: 100,
          onUsTotal: 40,
          sideNetPosition: 60,
          netAdjustment: 0,
          netPosition: 60,
          netPositionLabel: "We Have More",
          forUsLines: [{ label: "Cash", value: 100, category: "Cash", side: "forUs" }],
          onUsLines: [{ label: "Loan", value: 40, category: "Loan", side: "onUs" }],
        },
        {
          companyId: 2,
          companyCode: "B",
          companyName: "Beta Retail",
          companyType: "retail",
          forUsTotal: 80,
          onUsTotal: 30,
          sideNetPosition: 50,
          netAdjustment: 0,
          netPosition: 50,
          netPositionLabel: "We Have More",
          forUsLines: [{ label: "Customer A/R", value: 80, category: "Asset", side: "forUs" }],
          onUsLines: [{ label: "Supplier Cash Payable", value: 30, category: "Liability", side: "onUs" }],
        },
      ],
    };

    const buffer = await generateGroupNetPositionExcel(snapshot);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(toArrayBuffer(buffer));

    expect(workbook.getWorksheet("Group Summary")).toBeTruthy();
    expect(workbook.getWorksheet("What We Have")).toBeTruthy();
    expect(workbook.getWorksheet("What We Owe")).toBeTruthy();
    expect(workbook.worksheets).toHaveLength(5);

    const summary = defined(workbook.getWorksheet("Group Summary"), "Group Summary worksheet");
    expect(summary.getCell("A1").value).toContain("2026-09-09");
    expect(summary.getCell("A2").value).toBe("Companies included");
    expect(summary.getCell("B2").value).toBe(2);
    expect(summary.getCell("A3").value).toBe("Excluded");
    expect(summary.getCell("B3").value).toBe("Properties, Factory, Factory V2, Supplier Partner");

    // Diagnostic differences must never appear in either the summary or side detail.
    for (const sheet of workbook.worksheets) {
      sheet.eachRow((row) => {
        row.eachCell((cell) => {
          expect(String(cell.value ?? "")).not.toContain("Intercompany difference: unmatched");
        });
      });
    }
    expect(summary.getCell("B5").value).toBe(180);
    expect(summary.getCell("B6").value).toBe(70);
    expect(summary.getCell("B7").value).toBe(110);
    const companySheetNames = workbook.worksheets.slice(3).map((sheet) => sheet.name);
    expect(companySheetNames.some((name) => name.includes("Alpha"))).toBe(true);
    expect(companySheetNames.some((name) => name.includes("Beta"))).toBe(true);
  });
});
