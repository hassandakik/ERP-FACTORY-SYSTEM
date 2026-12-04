/**
 * Two production-value reports for the Production Comparison screen: Period A
 * (November 2026) and Period B (October 2026), served by their `from` date.
 */
import type { ReportData } from "@/pages/factory/productioncomparison/types";
import type { FakeApi } from "../../fakeApi";

export const REPORT_URL = "/api/factory/production-value-report";
export const A_FROM = "2026-11-01";
export const A_TO = "2026-11-30";
export const B_FROM = "2026-10-01";
export const B_TO = "2026-10-31";

export const periodA: ReportData = {
  production: {
    totalBales: 15,
    totalWeightKg: 750.5,
    byProduct: [
      {
        articleCode: "HMD1001",
        productName: "Cream Shirts",
        categoryName: "Shirts",
        qty: 10,
        totalWeightKg: 450.5,
        mixBatchIds: [1, 2],
        workers: [
          { id: 1, name: "Ali", qty: 6 },
          { id: 2, name: "Bea", qty: 4 },
        ],
      },
      {
        articleCode: "HMD1205",
        productName: "Grade2 Jeans",
        categoryName: "Jeans",
        qty: 5,
        totalWeightKg: 300,
        mixBatchIds: [3],
        workers: [{ id: 1, name: "Ali", qty: 5 }],
      },
    ],
    linkedBatches: [
      { id: 1, totalWeightKg: 200 },
      { id: 2, totalWeightKg: 250 },
      { id: 3, totalWeightKg: 310 },
    ],
  },
  summary: { batchCost: 900, productionValue: 2150, statusValue: 1250 },
  supplierMixBreakdown: [
    { date: "2026-11-02", supplierName: "Acme", totalKg: 400, totalCost: 800 },
    { date: "2026-11-03", supplierName: "Acme", totalKg: 100, totalCost: 150 },
    { date: "2026-11-03", supplierName: "Bolt", totalKg: 60, totalCost: 90 },
  ],
};

export const periodB: ReportData = {
  production: {
    totalBales: 10,
    totalWeightKg: 450,
    byProduct: [
      {
        articleCode: "HMD1001",
        productName: "Cream Shirts",
        categoryName: "Shirts",
        qty: 8,
        totalWeightKg: 400,
        mixBatchIds: [9],
        workers: [{ id: 2, name: "Bea", qty: 8 }],
      },
      { articleCode: "XYZ9", productName: "Loose Socks", categoryName: "Socks", qty: 2, totalWeightKg: 50 },
    ],
    linkedBatches: [{ id: 9, totalWeightKg: 420 }],
  },
  summary: { batchCost: 700, productionValue: 1700, statusValue: 1000 },
  supplierMixBreakdown: [{ date: "2026-10-05", supplierName: "Acme", totalKg: 250, totalCost: 500 }],
};

export const emptyReport: ReportData = {
  production: { totalBales: 0, totalWeightKg: 0, byProduct: [] },
};

/** Serve both periods by their start date; any other range is empty. */
export function serveReports(api: FakeApi, a: ReportData = periodA, b: ReportData = periodB): void {
  api.get(REPORT_URL, ({ query }) => {
    if (query.get("from") === A_FROM) return a;
    if (query.get("from") === B_FROM) return b;
    return emptyReport;
  });
  api.get("/api/factory/workers", [
    { id: 1, fullName: "Ali", active: true },
    { id: 2, fullName: "Bea", active: true },
    { id: 3, fullName: "Cid", active: true },
    { id: 4, fullName: "Old", active: false },
  ]);
  api.get("/api/factory/worker-categories", [{ id: 1, name: "Pressing team", workerIds: [1, 2] }]);
  api.get("/api/factory/bale-products", [{ code: "HMD1001", articleCode: "HMD1001", nameAr: "قمصان كريم" }]);
}
