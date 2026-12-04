/** Preview rows, affected batches and the mount helper for the raw stock recalculation screen. */
import React from "react";
import RawStockRecalculate from "@/pages/factory/production-raw-stock/RawStockRecalculate";
import type { AffectedMixBatchRow, RecalcRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import type { FakeResponse } from "../../fakeApi";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export const recalcRow = (
  containerId: number,
  containerNumber: string,
  overrides: Partial<RecalcRow> = {}
): RecalcRow => ({
  containerId,
  rawStockId: containerId + 100,
  containerNumber,
  containerStatus: "OPEN",
  supplierId: 3,
  supplierName: "Atlas Rags",
  currencyCode: "USD",
  receivedKg: 12000,
  usedKg: 4500,
  remainingKg: 7500,
  fullyUsed: false,
  activeRawStockRowExists: true,
  rawStockDeleted: false,
  mixSourceCount: 2,
  affectedOpenBatchCount: 1,
  affectedCompletedBatchCount: 0,
  old: { costPerKg: 0.85, costPerKgUsd: 0.85 },
  next: { costPerKg: 0.9125, costPerKgUsd: 0.9125 },
  diffPct: 7.35,
  changed: true,
  fxUnresolved: false,
  ...overrides,
});

export const PREVIEW: RecalcRow[] = [
  recalcRow(11, "MSCU-11"),
  recalcRow(12, "MSCU-12", { containerStatus: "CLOSED", fullyUsed: true, remainingKg: 0 }),
  recalcRow(13, "TGHU-13", { currencyCode: "EUR", changed: false, fxUnresolved: true }),
  recalcRow(14, "TGHU-14", { changed: false, diffPct: 0 }),
];

export const AFFECTED: AffectedMixBatchRow[] = [
  {
    batchId: 21,
    batchCode: "MB-2026-021",
    name: "Morning blend",
    status: "ACTIVE",
    batchDate: null,
    wasCompleted: false,
    totalWeightKg: 2000,
    weightKgFromSelectedContainers: 1500,
    oldCostPerKg: 0.85,
    newCostPerKg: 0.896875,
    costDifferencePerKg: 0.046875,
    totalCostDifference: 93.75,
    oldTotalCost: 1700,
    newTotalCost: 1793.75,
    diffPct: 5.51,
    baleCount: 5,
    sourceContainerNumbers: ["MSCU-11"],
    sourceChanges: [
      { containerId: 11, containerNumber: "MSCU-11", weightKg: 1500, oldCostPerKgUsd: 0.85, newCostPerKgUsd: 0.9125 },
    ],
  },
];

export function openRecalc(options: { preview?: FakeResponse | RecalcRow[]; api?: RenderPageOptions["api"] } = {}) {
  return renderPage(<RawStockRecalculate />, {
    appMode: "factory",
    route: "/factory/raw-stock/recalculate",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake
        .get("/api/factory/raw-stock/recalc/preview", options.preview ?? PREVIEW)
        .post("/api/factory/raw-stock/recalc/mix-batches-preview", AFFECTED);
      options.api?.(fake);
    },
  });
}

export const cellsOf = (row: Element) => [...row.querySelectorAll("td")].map((cell) => cell.textContent);
