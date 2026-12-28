/**
 * Partial offload cost consistency: the fixed container value (valuation kg) is
 * divided by the actual received kg everywhere it is computed or shown.
 *
 * Source-text checks replaced by behaviour (the old third test read module text):
 * - offloadFormCalculations contains "resolveFactoryOffloadValuationKg" and
 *   "return totalUsd / receivedKg;" (not "/ valuationKg") -> "UI preview ..."
 *   test: computeEstimatedAvgCostKg on a short receipt equals the server
 *   landed cost per kg (fixed value / received kg), not fixed value / valuation kg.
 * - containerLandedCost contains "allocationKg = receivedKg.gt(0) ? receivedKg :
 *   originalCostBasisKg" -> "landed cost falls back ..." test: with no received
 *   kg the allocation divisor is the valuation kg.
 * - rawStockOffload route contains "newReceivedKg: dReceivedKg.toNumber()" and
 *   "newContainerLandedCostPerKgUsd: dCostPerKgUsd.toNumber()" -> "server
 *   offload ..." test: writeFirstReceiptStockTx, run on an in-memory transaction,
 *   locks the supplier at the moving average of the received kg and the landed
 *   cost per kg.
 *
 * No module mocks: the shared `db` and `queryClient` objects are spied on and
 * the offload stage receives a stand-in transaction.
 * - rawStockAdj history route contains the costPerKgUsd-else-costPerKg
 *   expression -> "receipt history ..." test: GET
 *   /api/factory/raw-stock/history/:supplierId returns the USD rate, falling
 *   back to the native rate for legacy rows.
 * - postoffloaddialog/utils contains
 *   'key.startsWith("/api/factory/raw-stock/history/")' -> "post-offload
 *   refresh ..." test: invalidateChargeQueries' predicate matches history keys.
 */
import Decimal from "decimal.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { queryClient } from "@/lib/queryClient";
import type { Query } from "@tanstack/react-query";
import { resolveFactoryOffloadValuationKg } from "../shared/factoryOffloadValuation";
import { computeContainerLandedCost } from "../server/services/factory/costing-engine/containerLandedCost";
import {
  calculateMovingAverageRate,
  formatFactoryLockedRate,
} from "../server/services/factory/costing-engine/factoryCostingEngine";
import { computeEstimatedAvgCostKg } from "../client/src/pages/factory/production-raw-stock/offloadFormCalculations";
import { invalidateChargeQueries } from "../client/src/pages/factory/factory-containers/postoffloaddialog/utils";
import { writeFirstReceiptStockTx } from "../server/services/factory/rawStockOffload/offloadStockTx";
import { registerRawStockAdjustmentReadRoutes } from "../server/routes/factory/raw-stock/registerRawStockAdjustmentReadRoutes";
import type {
  OffloadCostingResult,
  OffloadReceiptTerms,
  OffloadRequest,
} from "../server/services/factory/rawStockOffload/offloadTypes";
import type { DbTransaction } from "../server/db";
import type { Request, Response } from "express";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

/** A drizzle-style select chain: `from` starts it, every other stage is optional, and it awaits to rows. */
interface SelectChain {
  from(source: unknown): unknown;
  innerJoin?(...args: unknown[]): unknown;
  leftJoin?(...args: unknown[]): unknown;
  where?(...args: unknown[]): unknown;
  for?(...args: unknown[]): unknown;
  orderBy?(...args: unknown[]): unknown;
  then?(resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown): Promise<unknown>;
}

/** A drizzle-style select chain that resolves to the next queued result. */
function selectFrom(queue: unknown[][]) {
  return () => {
    const result = queue.shift() ?? [];
    const builder: SelectChain = {
      from: () => builder,
      innerJoin: () => builder,
      leftJoin: () => builder,
      where: () => builder,
      for: () => builder,
      orderBy: () => builder,
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };
}

type LandedCostContainer = Parameters<typeof computeContainerLandedCost>[0];
type OffloadTxArgs = Parameters<typeof writeFirstReceiptStockTx>;

/** The transaction members the first-receipt stage calls before the test stops it. */
interface OffloadTxDouble {
  select?(fields?: unknown): unknown;
  execute?(query: unknown): unknown;
  update?(table: unknown): unknown;
}
type ContainerRow = OffloadRequest["container"];
/** The plan sections the first-receipt stage reads. */
interface OffloadPlanDouble {
  request: Omit<Partial<OffloadRequest>, "container"> & { container?: Partial<ContainerRow> };
  receipt: Partial<OffloadReceiptTerms>;
  costing: Partial<OffloadCostingResult>;
}

const buildContainerRow = (actualReceivedKg: string): Partial<ContainerRow> => ({
  id: 1,
  companyId: 1,
  containerNumber: "CMAU7353468",
  currencyCode: "USD",
  fxRateToUsd: "1",
  fxRateToUsdOffload: "1",
  fxRateConfirmed: true,
  totalKg: "24000",
  declaredKg: "24000",
  actualReceivedKg,
  ratePerKg: "0.500000",
  freight: "648",
  freightCurrencyCode: "USD",
  otherCharges: "0",
  commissionAmount: "0",
  dutyStatus: "NONE",
  dutyAmount: "0",
});

// The landed-cost engine reads only these container columns.
const buildContainer = (actualReceivedKg: string) => buildContainerRow(actualReceivedKg) as LandedCostContainer;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("partial offload cost consistency", () => {
  it("keeps the full container value fixed and divides it by actual received weight", () => {
    expect(
      resolveFactoryOffloadValuationKg({
        totalKg: "24000",
        declaredKg: "24000",
        receivedKg: "21340",
      })
    ).toBe(24000);

    const shortReceipt = computeContainerLandedCost(buildContainer("21340"), [], null, []);
    const fullReceipt = computeContainerLandedCost(buildContainer("24000"), [], null, []);

    expect(shortReceipt.valuationKg).toBe(24000);
    expect(shortReceipt.allocationKg).toBe(21340);
    expect(shortReceipt.fullCostUsd).toBeCloseTo(12648, 6);
    expect(fullReceipt.fullCostUsd).toBeCloseTo(12648, 6);
    expect(shortReceipt.costPerKgUsd).toBeCloseTo(12648 / 21340, 6);
    expect(fullReceipt.costPerKgUsd).toBeCloseTo(12648 / 24000, 6);
    expect(shortReceipt.costPerKgUsd).toBeGreaterThan(fullReceipt.costPerKgUsd);
  });

  it("keeps the supplier row as a true moving average using actual incoming kg and the canonical new rate", () => {
    const oldRemainingKg = new Decimal("122880");
    const oldLockedRate = new Decimal("0.630000");
    const incomingKg = new Decimal("21340");
    const canonicalIncomingRate = new Decimal(12648).div(incomingKg);

    const expected = oldRemainingKg
      .times(oldLockedRate)
      .plus(incomingKg.times(canonicalIncomingRate))
      .div(oldRemainingKg.plus(incomingKg));

    const actual = calculateMovingAverageRate({
      existingQuantityKg: oldRemainingKg,
      existingRatePerKg: oldLockedRate,
      incomingQuantityKg: incomingKg,
      incomingRatePerKg: canonicalIncomingRate,
    });

    expect(actual.toFixed(8)).toBe(expected.toFixed(8));
    expect(actual.toNumber()).not.toBe(canonicalIncomingRate.toNumber());
  });

  it("landed cost falls back to the valuation kg as divisor when nothing was received yet", () => {
    const notReceived = computeContainerLandedCost(buildContainer("0"), [], null, []);
    expect(notReceived.valuationKg).toBe(24000);
    expect(notReceived.allocationKg).toBe(24000);
    expect(notReceived.costPerKgUsd).toBeCloseTo(12648 / 24000, 6);
  });

  it("UI preview prices a short receipt exactly like the server landed cost", () => {
    const preview = computeEstimatedAvgCostKg({
      actualReceivedKg: "21340",
      selectedContainerId: "1",
      selectedContainer: { id: 1, totalKg: "24000", declaredKg: "24000", currencyCode: "USD" },
      costPerKg: "0.5",
      fxRateToUsd: "1",
      freight: "648",
      freightCurrencyCode: "USD",
      freightFxRate: "1",
      otherCharges: "0",
      otherChargesCurrencyCode: "USD",
      otherChargesFxRate: "1",
      commissionPersonName: "",
      commissionRate: "0",
      commissionFxRate: "1",
      commissionType: "PER_KG",
      additionalCharges: [],
      dutyAmount: "0",
      dutyPending: false,
    });
    const server = computeContainerLandedCost(buildContainer("21340"), [], null, []);

    // Material is valued on the agreed 24000 kg, then divided by the 21340 kg received.
    expect(preview).toBeCloseTo(12648 / 21340, 6);
    expect(preview).not.toBeCloseTo(12648 / 24000, 6);
    expect(preview).toBeCloseTo(server.costPerKgUsd, 6);
  });

  it("server offload feeds the supplier moving average the received kg and landed cost per kg", async () => {
    const landed = computeContainerLandedCost(buildContainer("21340"), [], null, []);
    const stop = new Error("stop after moving average");
    // The supplier holds 122880 kg at a locked 0.63 USD/kg before this receipt.
    const selects = [[{ id: 7, currentRawMaterialCostPerKgUsd: "0.630000" }]];
    const remainingReads = [{ rows: [{ kg: "122880" }] }];
    const supplierUpdates: Array<Record<string, unknown>> = [];
    const plan: OffloadPlanDouble = {
      request: { companyId: 1, containerId: 1, container: { ...buildContainerRow("21340"), supplierId: 7 } },
      receipt: { isSubsequentReceipt: false, dReceivedKg: new Decimal("21340") },
      costing: { dCostPerKgUsd: new Decimal(landed.costPerKgUsd) },
    };
    const tx: OffloadTxDouble = {
      select: selectFrom(selects),
      execute: async () => remainingReads.shift(),
      update: () => ({
        set: (values: Record<string, unknown>) => {
          supplierUpdates.push(values);
          return { where: () => Promise.reject(stop) };
        },
      }),
    };

    await expect(writeFirstReceiptStockTx(tx as DbTransaction, plan as OffloadTxArgs[1], null)).rejects.toBe(stop);

    expect(selects).toHaveLength(0);
    expect(remainingReads).toHaveLength(0);
    const expectedRate = calculateMovingAverageRate({
      existingQuantityKg: 122880,
      existingRatePerKg: 0.63,
      incomingQuantityKg: 21340,
      incomingRatePerKg: landed.costPerKgUsd,
    });
    // Had the valuation kg (24000) or the container rate been used, the locked rate would differ.
    const wrongRate = calculateMovingAverageRate({
      existingQuantityKg: 122880,
      existingRatePerKg: 0.63,
      incomingQuantityKg: 24000,
      incomingRatePerKg: 12648 / 24000,
    });
    expect(supplierUpdates).toHaveLength(1);
    expect(supplierUpdates[0].currentRawMaterialCostPerKgUsd).toBe(formatFactoryLockedRate(expectedRate));
    expect(supplierUpdates[0].currentRawMaterialCostPerKgUsd).not.toBe(formatFactoryLockedRate(wrongRate));
  });

  it("receipt history shows the USD rate set at offload, falling back to the native rate", async () => {
    const historyHandler = routeHandler(
      appWithRoutes(registerRawStockAdjustmentReadRoutes),
      "GET /api/factory/raw-stock/history/:supplierId"
    );

    const nextSelect = selectFrom([
      [],
      [],
      [
        {
          id: 1,
          receivedKg: "21340",
          usedKg: "0",
          costPerKgUsd: "0.592690",
          costPerKg: "0.500000",
          offloadedAt: new Date("2026-05-02T00:00:00Z"),
          containerNumber: "CMAU7353468",
          origin: null,
          currencyCode: "USD",
        },
        {
          id: 2,
          receivedKg: "10000",
          usedKg: "0",
          costPerKgUsd: "0",
          costPerKg: "0.630000",
          offloadedAt: new Date("2026-05-01T00:00:00Z"),
          containerNumber: "LEGACY1",
          origin: null,
          currencyCode: "USD",
        },
      ],
    ]);
    // Each select the route runs starts a chain that resolves to the next queued result.
    vi.spyOn(db, "select").mockImplementation(() => nextSelect() as ReturnType<typeof db.select>);
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const request: RequestDouble = { params: { supplierId: "7" }, session: { factoryCompanyId: 1 } };
    const response: Pick<Response, "status" | "json"> = res;

    await historyHandler(request as Request, response as Response, vi.fn());

    expect(res.status).not.toHaveBeenCalled();
    const rows = res.json.mock.calls[0][0] as Array<{ rawStockId: number; costPerKg: number }>;
    expect(rows.find((row) => row.rawStockId === 1)?.costPerKg).toBe(0.59269);
    expect(rows.find((row) => row.rawStockId === 2)?.costPerKg).toBe(0.63);
  });

  it("post-offload refresh invalidates every supplier history query", () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
    invalidateChargeQueries(5);

    const predicates = invalidateQueries.mock.calls
      .map(([filters]) => filters?.predicate)
      .filter((predicate): predicate is NonNullable<typeof predicate> => Boolean(predicate));
    const matches = (key: unknown) =>
      predicates.some((predicate) => {
        // The predicate reads only the query key.
        const query: Pick<Query, "queryKey"> = { queryKey: [key] };
        return predicate(query as Query);
      });

    expect(matches("/api/factory/raw-stock/history/7")).toBe(true);
    expect(matches("/api/factory/raw-stock/history/42")).toBe(true);
    expect(matches("/api/factory/raw-stock/adjustments")).toBe(false);
  });
});
