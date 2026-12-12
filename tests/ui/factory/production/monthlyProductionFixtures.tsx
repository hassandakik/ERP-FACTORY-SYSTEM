/** Matrix, worker and bale data plus mount helpers for the Monthly Production screens. */
import React from "react";
import FactoryMonthlyProductionMatrix from "@/pages/factory/monthly-production-matrix/FactoryMonthlyProductionMatrix";
import {
  FactoryMonthlyProductionBales,
  FactoryMonthlyProductionWorkers,
} from "@/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionDrilldown";
import type { MatrixResponse } from "@/pages/factory/monthly-production-matrix/FactoryMonthlyProductionMatrixCurrentMonth";
import type { Bale } from "@/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionWorkers";
import type { FakeResponse } from "../../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

/** Shared row order puts Winter Coats first; Cotton Wipers has no saved position. */
export const MATRIX: MatrixResponse = {
  products: [
    { id: 1, name: "Summer Mix A", articleCode: "SUM-A", categoryName: "Summer" },
    { id: 2, name: "Winter Coats", articleCode: "WIN-B", categoryName: "Winter" },
    { id: 3, name: "Cotton Wipers", articleCode: "WIP-1", categoryName: "Wipers" },
  ],
  monthly: [
    { productId: 1, month: "2026-10", quantity: 40 },
    { productId: 1, month: "2026-11", quantity: 25 },
    { productId: 2, month: "2026-10", quantity: 1200 },
    { productId: 3, month: "2026-11", quantity: 5 },
  ],
  rowOrder: [2, 1],
};

export const TWO_MONTHS = "/factory/monthly-production-matrix?months=2026-10,2026-11";

type MatrixOptions = {
  matrix?: FakeResponse | MatrixResponse;
  route?: string;
  role?: RenderPageOptions["role"];
  api?: RenderPageOptions["api"];
};

export function openMatrix({ matrix = MATRIX, route = TWO_MONTHS, role, api }: MatrixOptions = {}): RenderedPage {
  return renderPage(<FactoryMonthlyProductionMatrix />, {
    appMode: "factory",
    route,
    role,
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get("/api/factory/monthly-production-matrix", matrix);
      api?.(fake);
    },
  });
}

/** The desktop table rows as [item, ...month counts, total] text. */
export function matrixRows(): string[][] {
  return [...document.querySelectorAll("tbody tr, tfoot tr")].map((row) =>
    [...row.querySelectorAll("td")].map((cell, index) =>
      index === 0
        ? (cell.querySelector(".font-medium")?.textContent ?? cell.textContent ?? "")
        : (cell.textContent ?? "")
    )
  );
}

export const WORKERS = {
  product: { id: 1, name: "Summer Mix A", articleCode: "SUM-A" },
  months: ["2026-10", "2026-11"],
  workers: [
    {
      workerId: 7,
      workerName: "Amos Banda",
      quantity: 50,
      weightKg: "4500.5",
      monthlyBales: { "2026-10": 30, "2026-11": 20 },
    },
    {
      workerId: 0,
      workerName: "Unassigned",
      quantity: 15,
      weightKg: "1350",
      monthlyBales: { "2026-10": 10, "2026-11": 5 },
    },
  ],
  totalBales: 65,
  totalWeightKg: 5850.5,
};

export const WORKERS_ROUTE = "/factory/monthly-production-matrix/1/workers?months=2026-10,2026-11";

export function openWorkers(
  options: { workers?: FakeResponse | typeof WORKERS; route?: string; api?: RenderPageOptions["api"] } = {}
): RenderedPage {
  return renderPage(<FactoryMonthlyProductionWorkers />, {
    appMode: "factory",
    route: options.route ?? WORKERS_ROUTE,
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get("/api/factory/monthly-production-matrix/workers", options.workers ?? WORKERS);
      options.api?.(fake);
    },
  });
}

const bale = (id: number, reference: string, overrides: Partial<Bale> = {}): Bale => ({
  id,
  baleCode: `BL-${id}`,
  referenceNumber: reference,
  articleCode: "SUM-A",
  productName: "Summer Mix A",
  weightKg: "90.25",
  quantity: 1,
  status: "IN_STOCK",
  stockEntryDate: "2026-10-03T09:00:00Z",
  finalizedAt: null,
  category: "Summer",
  grade: "A",
  workerName: "Amos Banda",
  locationName: "Main Store",
  ...overrides,
});

export const BALES = {
  product: WORKERS.product,
  months: ["2026-10"],
  workerId: 7,
  page: 1,
  view: "condensed" as const,
  limit: 2,
  totalBales: 30,
  totalWeightKg: "2707.5",
  totalRows: 3,
  groups: [
    { date: "2026-10-03", productName: "Summer Mix A", quantity: 18, weightKg: "1624.5" },
    { date: "2026-10-04", productName: "Summer Mix A", quantity: 12, weightKg: "1083" },
  ],
  bales: [
    bale(101, "REF-0101"),
    bale(102, "REF-0102", {
      productName: "",
      articleCode: "",
      stockEntryDate: null,
      finalizedAt: "2026-10-04T12:00:00Z",
      grade: null,
      locationName: null,
      status: "SOLD_OUT",
    }),
  ],
};

export const BALES_ROUTE =
  "/factory/monthly-production-matrix/1/bales/7?months=2026-10&name=Amos+Banda&returnMonths=2026-10%2C2026-11";

export function openBales(options: { bales?: FakeResponse | typeof BALES; route?: string } = {}): RenderedPage {
  return renderPage(<FactoryMonthlyProductionBales />, {
    appMode: "factory",
    route: options.route ?? BALES_ROUTE,
    axe: FACTORY_AXE,
    api: (fake) => fake.get("/api/factory/monthly-production-matrix/bales", options.bales ?? BALES),
  });
}
