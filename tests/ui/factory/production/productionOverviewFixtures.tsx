/** Report data and the mount helper for the Factory Overview's Production tab. */
import React from "react";
import DailyProductionReport from "@/pages/factory/dailyproductionreport/DailyProductionReport";
import type { ReportData } from "@/pages/factory/dailyproductionreport/types";
import type { FakeResponse } from "../../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export const REPORT: ReportData = {
  from: "2026-12-01",
  to: "2026-12-01",
  costsHidden: false,
  valuationMode: "selling",
  summary: {
    batchCost: 2600,
    weightCost: 2550.5,
    productionValue: 4200,
    statusValue: 0,
    costValue: 3100,
    sellingValue: 4200,
    remainingMaterialValue: 300,
    consumedMaterialCost: 2550.5,
    profitValue: 1649.5,
    profitMarginPct: 39.27,
    missingSelectedPriceBales: 0,
    missingCostPriceBales: 0,
    missingSellingPriceBales: 0,
  },
  production: {
    totalBales: 30,
    totalWeightKg: 2700,
    totalValue: 3900,
    byProduct: [
      {
        articleCode: "SUM-A",
        productName: "Summer Mix A",
        categoryName: "Summer",
        qty: 20,
        totalWeightKg: 1800,
        costPricePerBale: 65,
        pricePerBale: 120,
        totalValue: 2400,
      },
      {
        articleCode: "WIN-B",
        productName: "Winter Coats",
        categoryName: "Winter",
        qty: 10,
        totalWeightKg: 900,
        costPricePerBale: 150,
        pricePerBale: 150,
        totalValue: 1500,
      },
    ],
    byCategory: [
      { categoryName: "Summer", qty: 20, totalWeightKg: 1800, totalValue: 2400 },
      { categoryName: "Winter", qty: 10, totalWeightKg: 900, totalValue: 1500 },
    ],
  },
  wipersGarbage: {
    totalWipersQty: 3,
    totalWipersKg: 150,
    totalGarbageQty: 1,
    totalGarbageKg: 50.5,
    totalWeightKg: 200.5,
    totalValue: 300,
    rows: [{ categoryName: "Wipers", subType: "wiper", qty: 3, totalWeightKg: 150, totalValue: 300 }],
    products: [
      {
        articleCode: "WIP-1",
        productName: "Cotton Wipers",
        categoryName: "Wipers",
        qty: 3,
        totalWeightKg: 150,
        costPricePerBale: 100,
        pricePerBale: 100,
        totalValue: 300,
      },
    ],
  },
  rawMaterial: {
    totalBatches: 2,
    totalWeightKg: 3000,
    totalCost: 2600,
    blendedCostPerKg: 0.8667,
    batches: [
      {
        id: 21,
        batchCode: "MB-2026-021",
        name: "Morning blend",
        totalWeightKg: "2000",
        costPerKg: "0.9",
        totalCost: "1800",
        batchDate: "2026-12-01",
        createdAt: "2026-12-01T08:00:00Z",
      },
      {
        id: 22,
        batchCode: "MB-2026-022",
        name: null,
        totalWeightKg: "1000",
        costPerKg: "0.8",
        totalCost: "800",
        batchDate: null,
        createdAt: "2026-12-01T15:00:00Z",
      },
    ],
  },
  balanceOnTable: { weightKg: 400, costPerKg: 0.75, value: 300 },
  filteredBalanceOnTable: { weightKg: 99.5, netChangeKg: 99.5, direction: "increase", costPerKg: 0.75, value: 74.63 },
  kgComparison: { producedKg: 2900.5, mixedKg: 3000, diffKg: -99.5, diffLabel: "less produced than mixed" },
};

export const ATTENDANCE = {
  dates: [
    { date: "2026-12-01", isWeekend: false },
    { date: "2026-12-02", isWeekend: false },
  ],
  workers: [
    {
      id: 1,
      employeeCode: "W-01",
      fullName: "Amos Banda",
      baseSalary: "3100",
      salaryType: "Monthly",
      transportAllowance: "310",
      attendance: { "2026-12-01": "Present", "2026-12-02": "HalfDay" },
      paidSalary: "200",
    },
    {
      id: 2,
      employeeCode: "W-02",
      fullName: "Daily Dan",
      baseSalary: "50",
      salaryType: "Daily",
      transportAllowance: "0",
      attendance: {},
      paidSalary: "0",
    },
  ],
};

export const SALARY_SUMMARY = {
  currentDay: 2,
  daysInMonth: 31,
  totalWorkerBaseSalary: 3100,
  totalWorkerTransport: 310,
  totalWorkerPaid: 200,
  totalEmployeeMonthlySalary: 6200,
  totalEmployeeBalance: 0,
  workerBreakdown: [],
  employeeBreakdown: [{ id: 5, name: "Grace Phiri", monthlySalary: 6200, expected: 400, balance: 400 }],
};

export interface OverviewOptions extends Omit<RenderPageOptions, "api"> {
  report?: ReportData | FakeResponse | ((query: URLSearchParams) => ReportData);
  api?: RenderPageOptions["api"];
}

export function openOverview({ report = REPORT, ...rest }: OverviewOptions = {}): RenderedPage {
  return renderPage(<DailyProductionReport />, {
    appMode: "factory",
    route: "/factory/overview?section=production",
    axe: FACTORY_AXE,
    ...rest,
    api: (api) => {
      api.get("/api/factory/production-value-report", ({ query }) =>
        typeof report === "function" ? report(query) : report
      );
      api.get("/api/factory/workers/attendance-report", ATTENDANCE);
      api.get("/api/factory/monthly-salary-summary", SALARY_SUMMARY);
      rest.api?.(api);
    },
  });
}

/** The last production report request's query, as a plain object. */
export function lastReportQuery(page: RenderedPage): Record<string, string> {
  const call = page.api.callsTo("GET", "/api/factory/production-value-report").at(-1);
  return Object.fromEntries(call?.query ?? []);
}
