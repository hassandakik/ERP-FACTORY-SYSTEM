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
 *   offload ..." test: rawStockOffloadRoutesTx hands applyOffloadMovingAverage
 *   the received kg and the landed cost per kg.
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

const harness = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  applyOffloadMovingAverage: vi.fn(),
  invalidateQueries: vi.fn(),
}));

vi.mock("../server/db", () => ({
  db: {
    select: vi.fn(() => {
      const result = harness.selectResults.shift() ?? [];
      const builder: Record<string, unknown> = {
        from: () => builder,
        innerJoin: () => builder,
        where: () => builder,
        orderBy: () => builder,
        then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject),
      };
      return builder;
    }),
  },
}));
vi.mock("../server/auth", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../server/services/factory/rawStockLockedRate", () => ({
  applyOffloadMovingAverage: harness.applyOffloadMovingAverage,
}));
vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: harness.invalidateQueries },
}));

import { resolveFactoryOffloadValuationKg } from "../shared/factoryOffloadValuation";
import { computeContainerLandedCost } from "../server/services/factory/containerLandedCost";
import { calculateMovingAverageRate } from "../server/services/factory/factoryCostingEngine";
import { computeEstimatedAvgCostKg } from "../client/src/pages/factory/production-raw-stock/offloadFormCalculations";
import { invalidateChargeQueries } from "../client/src/pages/factory/factory-containers/postoffloaddialog/utils";
import { rawStockOffloadRoutesTx } from "../server/routes/factory/raw-stock/rawStockOffloadRoutesTx";
import { registerRawStockAdjustmentReadRoutes } from "../server/routes/factory/raw-stock/registerRawStockAdjustmentReadRoutes";

type LandedCostContainer = Parameters<typeof computeContainerLandedCost>[0];
type OffloadTxArgs = Parameters<typeof rawStockOffloadRoutesTx>[0];
type RouteHandler = (req: unknown, res: unknown) => Promise<unknown>;

const buildContainer = (actualReceivedKg: string) =>
  ({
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
  }) as unknown as LandedCostContainer;

beforeEach(() => {
  vi.clearAllMocks();
  harness.selectResults.splice(0);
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
      freightFxRate: "1",
      otherCharges: "0",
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
    harness.applyOffloadMovingAverage.mockRejectedValueOnce(stop);
    const tx = {};

    await expect(
      rawStockOffloadRoutesTx({
        rso1: {
          isSubsequentReceipt: false,
          companyId: 1,
          containerId: 1,
          container: { ...buildContainer("21340"), supplierId: 7 },
          dReceivedKg: new Decimal("21340"),
          dCostPerKgUsd: new Decimal(landed.costPerKgUsd),
        } as unknown as OffloadTxArgs["rso1"],
        offload: {},
        tx: tx as OffloadTxArgs["tx"],
        req: { session: {} } as OffloadTxArgs["req"],
        writeOffloadAuditTx: vi.fn(),
      })
    ).rejects.toBe(stop);

    expect(harness.applyOffloadMovingAverage).toHaveBeenCalledWith(tx, {
      companyId: 1,
      supplierId: 7,
      newReceivedKg: 21340,
      newContainerLandedCostPerKgUsd: landed.costPerKgUsd,
    });
  });

  it("receipt history shows the USD rate set at offload, falling back to the native rate", async () => {
    const handlers = new Map<string, RouteHandler>();
    const app = {
      get: (route: string, ...chain: RouteHandler[]) => handlers.set(route, chain[chain.length - 1]),
    };
    registerRawStockAdjustmentReadRoutes(app as unknown as Parameters<typeof registerRawStockAdjustmentReadRoutes>[0]);

    harness.selectResults.push(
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
      ]
    );
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await handlers.get("/api/factory/raw-stock/history/:supplierId")!(
      { params: { supplierId: "7" }, session: { factoryCompanyId: 1 } },
      res
    );

    expect(res.status).not.toHaveBeenCalled();
    const rows = res.json.mock.calls[0][0] as Array<{ rawStockId: number; costPerKg: number }>;
    expect(rows.find((row) => row.rawStockId === 1)?.costPerKg).toBe(0.59269);
    expect(rows.find((row) => row.rawStockId === 2)?.costPerKg).toBe(0.63);
  });

  it("post-offload refresh invalidates every supplier history query", () => {
    invalidateChargeQueries(5);

    const predicates = harness.invalidateQueries.mock.calls
      .map(([filters]) => filters?.predicate)
      .filter((predicate): predicate is (query: { queryKey: unknown[] }) => boolean => Boolean(predicate));
    const matches = (key: unknown) => predicates.some((predicate) => predicate({ queryKey: [key] }));

    expect(matches("/api/factory/raw-stock/history/7")).toBe(true);
    expect(matches("/api/factory/raw-stock/history/42")).toBe(true);
    expect(matches("/api/factory/raw-stock/adjustments")).toBe(false);
  });
});
