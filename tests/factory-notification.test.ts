import { beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, notificationRouteHarness } from "./helpers/notificationRouteHarness";

const h = vi.hoisted(() => ({
  dispatchNotification: vi.fn(async (_opts: Record<string, unknown>) => undefined),
  transaction: vi.fn(),
  execute: vi.fn(),
  commit: vi.fn(),
  loadSnapshot: vi.fn(),
  postFinancial: vi.fn(),
  reverseFinancial: vi.fn(),
  offloadStep: vi.fn(),
  offloadTx: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../server/db", () => ({ db: { transaction: h.transaction } }));
vi.mock("../server/lib/logger", () => ({ logger: h.logger }));
vi.mock("../server/services/notificationPushDelivery", () => ({ processPendingWebPush: vi.fn() }));
vi.mock("../server/services/webPushTransport", () => ({ isWebPushConfigured: () => false }));
vi.mock("../server/lib/notificationService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/lib/notificationService")>()),
  dispatchNotification: h.dispatchNotification,
}));
vi.mock("../server/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("../server/lib/factoryAccessControl", () => ({
  requireFactoryTabAccess: () => vi.fn(),
  getFactoryAccessState: async () => ({ companyId: 3, userId: "operator-1", role: "Admin", hasFactoryAccess: true }),
}));
vi.mock("../server/services/factory/customer-orders/loadingDispatchComparisonData", () => ({
  loadFactoryLoadingDispatchComparisonSnapshot: h.loadSnapshot,
}));
// Financial arithmetic and persistence have separate integration coverage.
// Keep the route's commit/replay decision and the actual event helper real.
vi.mock("../server/services/factory/dispatchTripFinancialPosting", () => ({
  postDispatchTripFinancialTx: h.postFinancial,
  reverseDispatchTripFinancialTx: h.reverseFinancial,
  TripFinancialPostingError: class extends Error {},
}));
vi.mock("../server/services/factory/rawStockOffload/offloadPlan", () => ({ planContainerOffload: h.offloadStep }));
vi.mock("../server/services/factory/rawStockOffload/offloadStockTx", () => ({
  writeSubsequentReceiptTx: h.offloadTx,
  writeFirstReceiptStockTx: vi.fn(),
  insertOffloadAdditionalChargesTx: vi.fn(),
}));
vi.mock("../server/routes/factory/raw-stock/rawStockReverseOffloadRoute", () => ({
  registerRawStockReverseOffloadRoute: () => undefined,
}));
vi.mock("../server/services/factory/factory-voucher-posting/factoryVoucherPosting", () => ({
  postFactoryVoucherTx: vi.fn(),
}));
vi.mock("../server/services/helpers/auditHelpers", () => ({ logAudit: async () => undefined }));
vi.mock("../server/services/factory/helpers/factoryRecordHelpers", () => ({
  writeDaybookEntry: async () => undefined,
}));
vi.mock("../server/services/factory/containerCommissionJournal", () => ({
  syncContainerCommissionJournalTx: async () => undefined,
}));

import { EVENT_TYPES } from "../client/src/pages/notification-settings/NotificationSettingsEventCatalog";
import { NOTIFICATION_EVENT_TYPES } from "../server/lib/notificationService";
import { notifyFactoryCommitted } from "../server/lib/factoryLifecycleNotifications";
import { registerFactoryLoadingDispatchLifecycleRoutes } from "../server/routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleRoutes";
import { registerFactoryLoadingDispatchPostingRoutes } from "../server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes";
import { registerRawStockOffloadRoutes } from "../server/routes/factory/raw-stock/rawStockOffloadRoutes";
import Decimal from "decimal.js";

const lifecycle = notificationRouteHarness(registerFactoryLoadingDispatchLifecycleRoutes);
const financial = notificationRouteHarness(registerFactoryLoadingDispatchPostingRoutes);
const offloadRoute = notificationRouteHarness(registerRawStockOffloadRoutes);
const base = "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId";
const params = { id: "100", dispatchId: "8" };
const bale = {
  orderBaleId: 11,
  baleId: 12,
  baleReference: "BALE-12",
  articleCode: "SHIRT",
  productName: "Shirts",
  weightKg: 10,
};
const snapshot = {
  order: { id: 100, status: "LOADING", containerNumber: "CONTAINER-1", invoiceNumber: null, deletedAt: null },
  trips: [{ id: "8", dispatchNumber: 1, status: "OPEN", truckPlate: "ABC-1" }],
  loaded: [bale],
  scans: [
    {
      ...bale,
      scanId: "21",
      dispatchId: "8",
      dispatchNumber: 1,
      scannedBy: "operator",
      scannedAt: "2026-11-01T12:00:00.000Z",
    },
  ],
  expectedBales: [],
  expectedArticles: [],
};
function closeRows(revision = 2) {
  return [
    [{ id: 100, status: "LOADING", deletedAt: null }],
    [{ id: 8, status: "OPEN", dispatchNumber: 1, truckPlate: "ABC-1" }],
    [{ nextRevision: revision }],
    [{ id: 8, status: "CLOSED", dispatchNumber: 1, closedAt: "2026-11-24T12:00:00Z" }],
    [{ ...bale, scanId: 21 }],
    [{ companyName: "Factory", customerName: "Customer", loadingStatus: "LOADING" }],
    [{ id: 52, closedAt: "2026-11-24T12:00:00Z" }],
    [],
  ];
}
function queryResults(rows: unknown[][]) {
  for (const result of rows) h.execute.mockResolvedValueOnce({ rows: result });
}
async function closeReview() {
  h.execute.mockResolvedValueOnce({ rows: [] });
  const response = await lifecycle("GET", base + "/close-preview", { params });
  expect(response.status).toBe(200);
  return response.body as { fingerprint: string };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.dispatchNotification.mockReset().mockResolvedValue(undefined);
  h.execute.mockReset().mockImplementation(() => {
    throw new Error("Unexpected SQL request");
  });
  h.commit.mockReset().mockResolvedValue(undefined);
  h.loadSnapshot.mockReset().mockResolvedValue(snapshot);
  h.postFinancial.mockReset().mockResolvedValue({ status: "POSTED", revision: 2, replayed: false, voucherIds: [91] });
  h.reverseFinancial.mockReset().mockResolvedValue({ status: "REVERSED", revision: 2, reversedVoucherIds: [92] });
  h.offloadStep.mockReset().mockResolvedValue({
    request: { companyId: 3, containerId: 7, receivedKg: "10", container: { containerNumber: "RAW-7" } },
    receipt: { isSubsequentReceipt: true },
  });
  h.offloadTx.mockReset();
  h.transaction.mockReset().mockImplementation(async (callback: (tx: object) => Promise<unknown>) => {
    const result = await callback({ execute: h.execute });
    await h.commit();
    return result;
  });
});

describe("Factory notification helper contracts", () => {
  it("makes every registered Factory event available for recipient configuration", () => {
    const configured = new Set<string>(EVENT_TYPES.map(({ id }) => id));
    // Ignore-proforma approvals go straight to the company's Admin/Owner approvers, not to configurable rules.
    const approverDirected = new Set<string>([NOTIFICATION_EVENT_TYPES.FACTORY_IGNORE_PROFORMA_APPROVAL]);
    const registered = Object.values(NOTIFICATION_EVENT_TYPES).filter(
      (event) => event.startsWith("FACTORY_") && !approverDirected.has(event)
    );
    expect(registered.length).toBeGreaterThan(0);
    for (const event of registered) expect(configured.has(event)).toBe(true);
  });

  it("fails closed when source company or entity identity is invalid", () => {
    for (const invalid of [undefined, null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      for (const [companyId, entityId] of [
        [invalid, 8],
        [3, invalid],
      ]) {
        notifyFactoryCommitted({
          eventType: "FACTORY_MIX_BATCH_CREATED",
          companyId,
          entityId,
          entityType: "factory_mix_batch",
          reference: "MIX-8",
          title: "Created",
        });
      }
    }
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it("keeps successive signed revisions distinct while preserving company and actor", () => {
    for (const revision of [1, 2]) {
      notifyFactoryCommitted({
        eventType: "FACTORY_DISPATCH_TRIP_POSTED",
        companyId: 3,
        entityType: "factory_loading_dispatch",
        entityId: 8,
        revision,
        userId: "operator",
        reference: "Trip-8",
        title: "Posted",
      });
    }
    expect(h.dispatchNotification.mock.calls.map(([input]) => input)).toEqual([
      expect.objectContaining({
        companyId: 3,
        entityId: 8,
        triggeredByUserId: "operator",
        idempotencyKey: "factory_loading_dispatch:8:1",
      }),
      expect.objectContaining({
        companyId: 3,
        entityId: 8,
        triggeredByUserId: "operator",
        idempotencyKey: "factory_loading_dispatch:8:2",
      }),
    ]);
  });

  it("leaves attendance edits eligible for short-window deduplication and truncates references", () => {
    notifyFactoryCommitted({
      eventType: "FACTORY_ATTENDANCE_UPDATED",
      companyId: 3,
      entityType: "factory_attendance",
      entityId: 10,
      reference: "x".repeat(300),
      title: "Attendance",
      isUpdate: true,
    });
    expect(h.dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: undefined,
        message: `Attendance: ${"x".repeat(100)}`,
      })
    );
  });

  it("rejects invalid revisions without dispatch", () => {
    for (const revision of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
      notifyFactoryCommitted({
        eventType: "FACTORY_DISPATCH_TRIP_REVERSED",
        companyId: 3,
        entityType: "factory_loading_dispatch",
        entityId: 8,
        revision,
        reference: "Trip-8",
        title: "Reversed",
      });
    }
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it("returns immediately and contains delivery rejection", async () => {
    const delivery = deferred<undefined>();
    h.dispatchNotification.mockReturnValueOnce(delivery.promise);
    expect(
      notifyFactoryCommitted({
        eventType: "FACTORY_MIX_BATCH_CREATED",
        companyId: 3,
        entityType: "factory_mix_batch",
        entityId: 8,
        reference: "MIX-8",
        title: "Created",
      })
    ).toBeUndefined();
    delivery.reject(new Error("Push unavailable"));
    await Promise.resolve();
    expect(h.logger.error).toHaveBeenCalledWith(
      "[Factory Notifications] dispatch failed",
      expect.objectContaining({ companyId: 3, entityId: 8 })
    );
  });
});

describe("Factory container receipt notifications", () => {
  it("keeps distinct receipt identities for successive offloads of the same container", async () => {
    for (const receiptId of [101, 102]) {
      h.offloadTx.mockImplementationOnce(async () => ({
        rawStock: { id: 70 },
        receiptId,
        replayed: false,
        commission: null,
      }));
      expect(await offloadRoute("POST", "/api/factory/raw-stock/offload")).toMatchObject({
        status: 200,
        body: { rawStock: { id: 70 } },
      });
    }
    expect(h.dispatchNotification.mock.calls.map(([input]) => input)).toEqual([
      expect.objectContaining({
        eventType: "FACTORY_CONTAINER_OFFLOADED",
        companyId: 3,
        entityId: 7,
        idempotencyKey: "factory_container:7:101",
      }),
      expect.objectContaining({
        eventType: "FACTORY_CONTAINER_OFFLOADED",
        companyId: 3,
        entityId: 7,
        idempotencyKey: "factory_container:7:102",
      }),
    ]);
  });

  it("does not notify a replayed receipt", async () => {
    h.offloadTx.mockImplementationOnce(async () => ({
      rawStock: { id: 70 },
      receiptId: 101,
      replayed: true,
      commission: null,
    }));
    expect(await offloadRoute("POST", "/api/factory/raw-stock/offload")).toMatchObject({ status: 200 });
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it("does not notify an offload whose commit fails", async () => {
    h.offloadTx.mockImplementationOnce(async () => ({
      rawStock: { id: 70 },
      receiptId: 101,
      replayed: false,
      commission: null,
    }));
    h.commit.mockRejectedValueOnce(new Error("Offload commit failed"));
    expect(await offloadRoute("POST", "/api/factory/raw-stock/offload")).toMatchObject({ status: 400 });
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it.each([
    { isSubsequentReceipt: false, replayed: false },
    { isSubsequentReceipt: true, replayed: false },
    { isSubsequentReceipt: true, replayed: true },
  ])(
    "returns the persisted receipt identity (continuation=$isSubsequentReceipt, replayed=$replayed)",
    async ({ isSubsequentReceipt, replayed }) => {
      const { writeFirstReceiptStockTx, writeSubsequentReceiptTx } = await vi.importActual<
        typeof import("../server/services/factory/rawStockOffload/offloadStockTx")
      >("../server/services/factory/rawStockOffload/offloadStockTx");
      const { factoryRawStock } = await import("../shared/schema");
      const rawStock = { id: 70, receivedKg: "10", costPerKg: "1", costPerKgUsd: "1" };
      const container = {
        id: 7,
        supplierId: null,
        containerNumber: "RAW-7",
        totalKg: "100",
        status: "PARTIALLY_RECEIVED",
      } as Parameters<typeof writeFirstReceiptStockTx>[1]["request"]["container"];
      const reads: unknown[][] = [[container], [{ ...rawStock, receivedKg: "5" }]];
      if (replayed) reads.push([{ id: 101 }]);
      const txDouble: Pick<Parameters<typeof writeFirstReceiptStockTx>[0], "select" | "insert" | "update"> = {
        select: vi.fn().mockImplementation(() => {
          const result = reads.shift() ?? [];
          return {
            from: () => ({
              where: () => ({
                for: async () => result,
                then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(result).then(resolve),
              }),
            }),
          };
        }),
        insert: vi.fn().mockImplementation((table: unknown) => ({
          values: () => ({ returning: async () => (table === factoryRawStock ? [rawStock] : [{ id: 101 }]) }),
        })),
        update: vi.fn().mockImplementation(() => ({
          set: () => ({
            where: () => ({
              returning: async () => [rawStock],
              then: (resolve: (result: unknown[]) => unknown) => Promise.resolve([]).then(resolve),
            }),
          }),
        })),
      };
      const tx = txDouble as Parameters<typeof writeFirstReceiptStockTx>[0];
      type Plan = Parameters<typeof writeFirstReceiptStockTx>[1];
      const noAllocations: Plan["receipt"]["mixBatchAllocationsArr"] = [];
      const noCharges: Plan["charges"]["additionalChargesArr"] = [];
      const plan = {
        request: {
          companyId: 3,
          containerId: 7,
          receivedKg: "5",
          container,
          body: { idempotencyKey: replayed ? "receipt-101" : undefined },
          materialSupplier: undefined,
        },
        receipt: {
          isSubsequentReceipt,
          currencyCode: "USD",
          fxRate: 1,
          offloadDate: "2026-11-24",
          declaredKg: "100",
          dReceivedKg: new Decimal(5),
          mixBatchAllocationsArr: noAllocations,
        },
        charges: { additionalChargesArr: noCharges },
        costing: {
          dCostPerKgUsd: new Decimal(1),
          dInclusiveCostPerKg: new Decimal(1),
          newStatus: "PARTIALLY_RECEIVED",
        },
      } as Plan;
      const write = isSubsequentReceipt ? writeSubsequentReceiptTx : writeFirstReceiptStockTx;
      const offload = await write(tx, plan, "operator-1");
      expect(offload).toMatchObject({ rawStock: { id: 70 }, receiptId: 101 });
      if (isSubsequentReceipt) expect(offload.replayed).toBe(replayed);
    }
  );
});

describe("Factory route commit boundaries", () => {
  it("emits the relocated close hook only after closure history and the transaction commit", async () => {
    const review = await closeReview();
    expect(h.dispatchNotification).not.toHaveBeenCalled();
    queryResults(closeRows());
    const committed = deferred<void>();
    h.commit.mockReturnValueOnce(committed.promise);
    const response = lifecycle("POST", base + "/close", {
      params,
      body: { confirm: true, fingerprint: review.fingerprint },
    });
    await vi.waitFor(() => expect(h.commit).toHaveBeenCalledTimes(2));
    expect(h.dispatchNotification).not.toHaveBeenCalled();
    committed.resolve(undefined);
    expect(await response).toMatchObject({ status: 200, body: { status: "CLOSED", revision: 2 } });
    expect(h.dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "FACTORY_DISPATCH_TRIP_CLOSED",
        companyId: 3,
        entityId: 8,
        triggeredByUserId: "operator-1",
        idempotencyKey: "factory_loading_dispatch:8:2",
      })
    );
    expect(h.dispatchNotification).toHaveBeenCalledOnce();
  });

  it("does not emit for a refused close", async () => {
    queryResults(closeRows().slice(0, 2));
    const response = await lifecycle("POST", base + "/close", {
      params,
      body: { confirm: true, fingerprint: "0".repeat(64) },
    });
    expect(response).toMatchObject({ status: 409, body: { code: "REVIEW_CHANGED" } });
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it("does not emit when closure commit fails after its callback succeeds", async () => {
    const review = await closeReview();
    queryResults(closeRows());
    h.commit.mockRejectedValueOnce(new Error("Commit failed"));
    expect(
      await lifecycle("POST", base + "/close", { params, body: { confirm: true, fingerprint: review.fingerprint } })
    ).toMatchObject({ status: 500 });
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });

  it("uses the signed closure revision when a supervisor reopens a trip", async () => {
    queryResults([
      [{ id: 100, status: "LOADING", deletedAt: null }],
      [{ id: 8, status: "CLOSED" }],
      [{ installed: false }],
      [{ id: 52, revision: 2 }],
      [],
      [{ id: 8, status: "OPEN", reopenedAt: "2026-11-24T12:01:00Z" }],
      [],
    ]);
    expect(
      await lifecycle("POST", base + "/reopen", { params, body: { reason: "Driver changed trucks" } })
    ).toMatchObject({ status: 200, body: { status: "OPEN", revision: 2 } });
    expect(h.dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "FACTORY_DISPATCH_TRIP_REOPENED",
        companyId: 3,
        entityId: 8,
        idempotencyKey: "factory_loading_dispatch:8:2",
      })
    );
  });

  it.each([false, true])("emits a financial posting only for a new commit (replayed=%s)", async (replayed) => {
    h.postFinancial.mockResolvedValueOnce({ status: "POSTED", revision: 2, replayed, voucherIds: [91] });
    expect(
      await financial("POST", base + "/financial-finalize", {
        params,
        body: {
          confirm: true,
          sourceFingerprint: "a".repeat(64),
          chargeFingerprint: "b".repeat(64),
        },
      })
    ).toMatchObject({ status: 200, body: { replayed } });
    expect(h.dispatchNotification).toHaveBeenCalledTimes(replayed ? 0 : 1);
    if (!replayed)
      expect(h.dispatchNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "FACTORY_DISPATCH_TRIP_POSTED",
          companyId: 3,
          entityId: 8,
          idempotencyKey: "factory_loading_dispatch:8:2",
        })
      );
  });

  it("emits a committed financial reversal without blocking its success response on delivery", async () => {
    h.dispatchNotification.mockRejectedValueOnce(new Error("Push unavailable"));
    expect(
      await financial("POST", base + "/financial-reverse", {
        params,
        body: {
          confirm: true,
          reason: "Correct the signed trip",
        },
      })
    ).toMatchObject({ status: 200, body: { status: "REVERSED", revision: 2 } });
    expect(h.dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "FACTORY_DISPATCH_TRIP_REVERSED",
        companyId: 3,
        entityId: 8,
        idempotencyKey: "factory_loading_dispatch:8:2",
      })
    );
  });

  it("does not emit a financial reversal that fails to commit", async () => {
    h.commit.mockRejectedValueOnce(new Error("Commit failed"));
    expect(
      await financial("POST", base + "/financial-reverse", {
        params,
        body: {
          confirm: true,
          reason: "Correct the signed trip",
        },
      })
    ).toMatchObject({ status: 500 });
    expect(h.dispatchNotification).not.toHaveBeenCalled();
  });
});
