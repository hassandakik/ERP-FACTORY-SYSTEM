/** Shared fixtures and the mount helper for the Factory Raw Production screen. */
import React from "react";
import ProductionRawStock from "@/pages/factory/production-raw-stock/ProductionRawStock";
import type { RawStockRow } from "@/pages/factory/production-raw-stock/RawStockTable";
import type { MixBatchPrintRow, MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchList";
import type { FakeResponse } from "../../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export function stockRow(
  overrides: Partial<RawStockRow> & { supplierId: number | null; supplierName: string }
): RawStockRow {
  return {
    categoryId: null,
    categoryName: null,
    sourceType: "CONTAINER",
    currencyCode: "USD",
    receivedKg: "0",
    usedKg: "0",
    remainingKg: "0",
    freeKg: "0",
    costPerKg: "0",
    costPerKgUsd: "0",
    valueRemaining: "0",
    valueRemainingUsd: "0",
    lastOffloaded: "2026-11-20T10:00:00.000Z",
    ...overrides,
  };
}

/** Two Cyprus sources, one uncategorised source and an empty one. */
export const ATLAS = stockRow({
  supplierId: 1,
  supplierName: "Atlas Rags",
  categoryId: 10,
  categoryName: "Cyprus",
  receivedKg: "12000",
  usedKg: "4500",
  remainingKg: "7500",
  freeKg: "7500",
  costPerKg: "0.85",
  costPerKgUsd: "0.85",
  valueRemaining: "6375",
  valueRemainingUsd: "6375",
});
export const BALTIC = stockRow({
  supplierId: 2,
  supplierName: "Baltic Textiles",
  categoryId: 10,
  categoryName: "Cyprus",
  sourceType: "OPENING_BALANCE",
  receivedKg: "3000",
  usedKg: "1000",
  remainingKg: "2000",
  freeKg: "2000",
  costPerKg: "1.1",
  costPerKgUsd: "1.1",
  valueRemaining: "2200",
  valueRemainingUsd: "2200",
});
export const LOCAL = stockRow({
  supplierId: 3,
  supplierName: "Local Sweep",
  receivedKg: "500",
  usedKg: "250.5",
  remainingKg: "249.5",
  freeKg: "249.5",
  costPerKg: "0.2",
  costPerKgUsd: "0.2",
  valueRemaining: "49.9",
  valueRemainingUsd: "49.9",
});
export const EMPTY_SOURCE = stockRow({
  supplierId: 4,
  supplierName: "Drained Co",
  categoryId: 10,
  categoryName: "Cyprus",
  receivedKg: "800",
  usedKg: "800",
  costPerKgUsd: "0.5",
});
export const RAW_STOCK = [ATLAS, BALTIC, LOCAL, EMPTY_SOURCE];

export function mixBatch(overrides: Partial<MixBatchRow> & { id: number; batchCode: string }): MixBatchRow {
  return {
    name: null,
    totalWeightKg: "0",
    usedKg: "0",
    remainingKg: "0",
    costPerKg: "0",
    totalCost: "0",
    status: "ACTIVE",
    operatorUser: null,
    batchDate: "2026-12-01",
    carryForwardFromId: null,
    createdAt: "2026-12-01T08:00:00.000Z",
    ...overrides,
  };
}

export const MORNING = mixBatch({
  id: 21,
  batchCode: "MB-2026-021",
  name: "Morning blend",
  totalWeightKg: "2000",
  usedKg: "1500",
  remainingKg: "500",
  costPerKg: "0.9",
  totalCost: "1800",
});
export const EVENING = mixBatch({
  id: 22,
  batchCode: "MB-2026-022",
  totalWeightKg: "1000",
  usedKg: "1000",
  remainingKg: "0",
  costPerKg: "1.2",
  totalCost: "1200",
  status: "COMPLETED",
  batchDate: "2026-12-02",
});
/** A carried-forward remainder: excluded from "Total Used" but listed. */
export const CARRIED = mixBatch({
  id: 23,
  batchCode: "MB-2026-021-CF",
  totalWeightKg: "500",
  remainingKg: "500",
  costPerKg: "0.9",
  totalCost: "450",
  status: "CARRY_FORWARD",
  carryForwardFromId: 21,
});
export const MIX_BATCHES = [MORNING, EVENING, CARRIED];

export const SUPPLIERS = [
  { id: 1, name: "Atlas Rags", supplierCategoryId: 10 },
  { id: 2, name: "Baltic Textiles", supplierCategoryId: 10 },
  { id: 3, name: "Local Sweep", supplierCategoryId: null },
];

export const PRINT_ROWS: MixBatchPrintRow[] = [
  {
    id: 21,
    batchCode: "MB-2026-021",
    name: "Morning blend",
    status: "ACTIVE",
    totalWeightKg: 2000,
    totalCost: 1800,
    costPerKg: "0.9",
    sources: [
      {
        id: 1,
        sourceName: "Atlas Rags",
        containerNumber: "MSKU1",
        supplierId: 1,
        categoryId: 10,
        categoryName: "Cyprus",
        weightKg: 1500,
        costPerKg: "0.85",
        totalCost: 1275,
      },
      {
        id: 2,
        sourceName: "Local Sweep",
        containerNumber: null,
        supplierId: 3,
        weightKg: 500,
        costPerKg: "1.05",
        totalCost: 525,
      },
    ],
  },
];

export interface RawStockOptions extends Omit<RenderPageOptions, "api"> {
  rawStock?: RawStockRow[] | FakeResponse;
  mixBatches?: MixBatchRow[];
  api?: RenderPageOptions["api"];
}

export function openRawStock({
  rawStock = RAW_STOCK,
  mixBatches = MIX_BATCHES,
  ...rest
}: RawStockOptions = {}): RenderedPage {
  return renderPage(<ProductionRawStock />, {
    appMode: "factory",
    route: "/factory/raw-stock",
    axe: FACTORY_AXE,
    ...rest,
    api: (api) => {
      api.get("/api/factory/raw-stock", rawStock);
      api.get("/api/factory/mix-batches", mixBatches);
      api.get("/api/factory/suppliers", SUPPLIERS);
      api.get("/api/factory/supplier-categories", [{ id: 10, name: "Cyprus", displayOrder: 1 }]);
      api.get("/api/factory/raw-stock/fixed-production-planner", { allocations20t: {}, revision: 0, locked: false });
      api.get("/api/factory/mix-batches-by-date", []);
      api.get("/api/factory/raw-stock/available-containers", []);
      api.get("/api/ledger-accounts", []);
      rest.api?.(api);
    },
  });
}
