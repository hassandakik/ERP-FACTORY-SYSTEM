/**
 * The raw-material cost workbook: what is flagged for review, how months are
 * compared, and that every supplier line still adds up to the batches. Read
 * back from the saved file.
 */
import { exportMixBatchCostAnalysis } from "@/pages/factory/production-raw-stock/exportMixBatchCostAnalysis";
import type { MixBatchCostSourceRow } from "@/pages/factory/production-raw-stock/mixBatchCostExportGroupDailySupplierCosts";
import { captureDownloads, readWorkbook } from "../downloads";
import { mixBatch } from "./rawStockFixtures";

const batch = (id: number, date: string | null, kg: string, cost: string, overrides = {}) =>
  mixBatch({ id, batchCode: `MB-${id}`, batchDate: date, totalWeightKg: kg, totalCost: cost, ...overrides });
const source = (mixBatchId: number, overrides: Partial<MixBatchCostSourceRow> = {}): MixBatchCostSourceRow => ({
  id: mixBatchId * 10,
  mixBatchId,
  supplierId: 1,
  supplierName: "Atlas Rags",
  categoryName: "Cyprus",
  containerNumber: "MSKU1",
  sourceBatchId: null,
  weightKg: "1000",
  totalCost: "900",
  costPerKg: "0.9",
  ...overrides,
});

async function workbook(...args: Parameters<typeof exportMixBatchCostAnalysis>) {
  const saved = captureDownloads();
  await exportMixBatchCostAnalysis(...args);
  const read = await readWorkbook(saved[0]);
  const sheets = Object.fromEntries(
    Object.entries(read).map(([sheet, rows]) => [sheet, rows.map((row) => row.map(shown))])
  );
  return { name: saved[0].name, sheets };
}
/** What Excel shows for a cell: the saved result of a formula. */
const shown = (cell: unknown) => (cell && typeof cell === "object" && "formula" in cell ? resultOf(cell) : cell);
const resultOf = (cell: object) => ("result" in cell ? cell.result : 0);
const body = (rows: unknown[][]) => rows.slice(4);
const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`);

describe("Raw material cost workbook", () => {
  it("compares a month with the calendar month before it, across the new year", async () => {
    const { name, sheets } = await workbook(
      [
        batch(3, "2026-01-05", "1000", "1100"),
        batch(2, "2025-12-20", "1000", "1000"),
        batch(1, "2025-10-01", "500", "400"),
        batch(9, "2026-01-05", "999", "999", { carryForwardFromId: 3 }),
      ],
      "2026-01"
    );
    expect(name).toBe("Raw_Materials_Cost_Analysis_2026-01.xlsx");
    const change = (row: unknown[]) => (typeof row[5] === "number" ? Number(row[5].toFixed(4)) : row[5]);
    // October has no November before December, so December has nothing to compare with.
    expect(body(sheets["Monthly Average"]).map((row) => [...row.slice(0, 4), change(row)])).toEqual([
      ["2026-01", 1, 1000, 1100, 0.1],
      ["2025-12", 1, 1000, 1000, "—"],
      ["2025-10", 1, 500, 400, "—"],
    ]);
    const [date, count, kg, cost, average, review, previous, delta] = sheets.Dashboard[11];
    expect([date, count, kg, cost, average, review, previous]).toEqual([day("2026-01-05"), 1, 1000, 1100, 1.1, 0, 1]);
    expect(Number(delta).toFixed(4)).toBe("0.1000");
  });

  it("flags lines without cost, weight, supplier or date instead of hiding them", async () => {
    const { name, sheets } = await workbook(
      [
        batch(5, "2026-02-02", "1000", "0", { name: "=HYPERLINK(1)" }),
        batch(6, null, "0", "50", { createdAt: "not a date" }),
        batch(7, "2026-02-02", "abc", "10"),
      ],
      "all-time",
      [
        source(5, { totalCost: "0" }),
        source(5, { id: 51, categoryName: null, weightKg: "0", totalCost: "0", containerNumber: "MSKU2" }),
        source(5, {
          id: 52,
          supplierId: null,
          supplierName: "",
          weightKg: "10",
          totalCost: "5",
          containerNumber: null,
        }),
        source(77),
      ]
    );
    expect(name).toBe("Raw_Materials_Cost_Analysis_All_Time.xlsx");
    expect(body(sheets["Mix Batch Details"]).map((row) => [row[0], row[1], row[2], row[3], row[4], row[8]])).toEqual([
      ["Unknown", "Unknown", "MB-6", "", 0, "CHECK WEIGHT"],
      [day("2026-02-02"), "2026-02", "MB-7", "", 0, "CHECK WEIGHT"],
      [day("2026-02-02"), "2026-02", "MB-5", "'=HYPERLINK(1)", 1000, "CHECK COST"],
    ]);
    // The source of a batch that is not in the export is left out.
    expect(body(sheets["Source Details"]).map((row) => [row[2], row[3], row[9]])).toEqual([
      ["Atlas Rags", "Cyprus", "CHECK SOURCE COST"],
      ["Atlas Rags", "Uncategorized", "CHECK SOURCE COST"],
      ["Unassigned supplier", "Cyprus", "CHECK SUPPLIER"],
    ]);
    const suppliers = body(sheets["Daily Supplier Costs"]).map((row) => [
      row[1],
      row[2],
      row[4],
      row[5],
      row[7],
      row[8],
    ]);
    expect(suppliers).toEqual([
      ["Unattributed / reconciliation", "Batch valuation", 0, 50, "", "REVIEW SOURCE VS BATCH"],
      ["DAILY TOTAL", "", 0, 50, "", "1 batch review(s)"],
      ["Atlas Rags", "Multiple categories", 1000, 0, "MSKU1, MSKU2", "CHECK SOURCE COST"],
      ["Unassigned supplier", "Cyprus", 10, 5, "", "CHECK SUPPLIER"],
      ["Unattributed / reconciliation", "Batch valuation", -10, 5, "", "REVIEW SOURCE VS BATCH"],
      ["DAILY TOTAL", "", 1000, 10, "", "2 batch review(s)"],
    ]);
    // Months without a calendar date, or without any weight, have no change to show.
    expect(body(sheets["Monthly Average"]).map((row) => [row[0], row[4], row[5], row[6]])).toEqual([
      ["Unknown", 0, "—", 1],
      ["2026-02", 0.01, "—", 2],
    ]);
  });

  it("says when the chosen month has no batches", async () => {
    const { sheets } = await workbook([batch(1, "2026-02-02", "1000", "900")], "2026-07");
    expect(sheets.Dashboard[8][0]).toBe("DAILY COST BREAKDOWN  ·  2026-07");
    expect(sheets.Dashboard[11][0]).toBe("No production mix batches recorded for this month.");
    expect(sheets.Dashboard[5][0]).toBe(0);
  });

  it("does not invent a change when the later month recorded no weight", async () => {
    const { sheets } = await workbook(
      [batch(2, "2026-03-02", "0", "0"), batch(1, "2026-02-02", "1000", "900")],
      "2026-03"
    );
    expect(body(sheets["Monthly Average"]).map((row) => row[5])).toEqual([0, "—"]);
    expect(sheets.Dashboard[11].slice(4, 8)).toEqual([0, 1, 0.9, -1]);
  });
});
