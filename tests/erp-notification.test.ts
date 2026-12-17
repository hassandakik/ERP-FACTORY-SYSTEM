import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, notificationRouteHarness, runNotificationHandler } from "./helpers/notificationRouteHarness";
import { PostingValidationError } from "../server/services/accounting/postingValidationError";

const h = vi.hoisted(() => ({
  dispatch: vi.fn(async (_input: Record<string, unknown>) => undefined),
  transaction: vi.fn(),
  selectResults: [] as unknown[][],
  ruleCompanies: [] as Array<{ companyId: number }>,
  createStockAdjustmentWithVoucher: vi.fn(),
  createVoucher: vi.fn(),
  createWithEntries: vi.fn(),
  postCentralVoucher: vi.fn(),
  postBalancedVoucher: vi.fn(),
  postJournalVoucher: vi.fn(),
  loadOverdueBalances: vi.fn(),
  connectSnapshot: vi.fn(),
  snapshotQuery: vi.fn(),
  releaseSnapshot: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../server/db", () => ({
  pool: { connect: h.connectSnapshot },
  db: {
    transaction: h.transaction,
    select: () => {
      const result = h.selectResults.shift() ?? [];
      const builder = {
        from: () => builder,
        where: () => builder,
        limit: async () => result,
        then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(result).then(resolve),
      };
      return builder;
    },
    selectDistinct: () => ({ from: () => ({ where: async () => h.ruleCompanies }) }),
  },
}));
vi.mock("../server/lib/logger", () => ({ logger: h.logger }));
vi.mock("../server/services/notificationPushDelivery", () => ({ processPendingWebPush: vi.fn() }));
vi.mock("../server/services/webPushTransport", () => ({ isWebPushConfigured: () => false }));
vi.mock("../server/lib/notificationService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/lib/notificationService")>()),
  dispatchNotification: h.dispatch,
}));
vi.mock("../server/storage", () => ({
  storage: { createStockAdjustmentWithVoucher: h.createStockAdjustmentWithVoucher, createVoucher: h.createVoucher },
}));
vi.mock("../server/auth", () => ({ requireAuth: vi.fn(), requireNonPOS: vi.fn() }));
vi.mock("../server/routes/helpers/_helpers", () => ({
  getCurrentExchangeRate: async () => 1,
  snapshotVoucherEntries: async (entries: unknown[]) => entries,
  buildVoucherChangesForCreate: () => ({}),
  logAudit: async () => undefined,
}));
vi.mock("../server/routes/intercompany-notification/intercompanyNotificationRoutes", () => ({
  triggerIntercompanyNotifications: async () => undefined,
}));
vi.mock("../server/lib/transporterAllocation", () => ({ autoReallocateLoansAccounts: async () => undefined }));
vi.mock("../server/services/accounting/zambia/zambiaVoucherRatePolicy", () => ({
  assertApprovedZmwVoucherRate: async () => null,
}));
vi.mock("../server/storage/stock-ops/transfers-create", () => ({
  DuplicateStockAdjustmentError: class extends Error {},
}));
vi.mock("../server/services/accounting/centralPostingEngine", async () => ({
  PostingValidationError: (await import("../server/services/accounting/postingValidationError")).PostingValidationError,
  postBalancedVoucherTx: h.postBalancedVoucher,
}));
vi.mock("../server/services/accounting/database-posting-dependencies/databasePostingDependencies", () => ({
  createDatabasePostingDependencies: () => ({}),
}));
vi.mock("../server/services/accounting/employeeBalancePosting", () => ({
  applyEmployeeBalanceDeltasTx: async () => undefined,
}));
vi.mock("../server/services/accounting/golden-coast/goldenCoastOwnerWithdrawalJournal", () => ({
  matchGoldenCoastOwnerWithdrawalJournal: async () => null,
}));
vi.mock("../server/routes/vouchers/centralJournalCreateRouteHelpers", () => ({
  GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM: "GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM",
  GC_OWNER_WITHDRAWAL_TEMPLATE_MESSAGE: "Confirm the template",
  syncJournalToOrderCharge: async () => undefined,
  writeFactoryDaybook: async () => undefined,
  postingStatus: () => 400,
}));
vi.mock("../server/services/accounting/erp-voucher-posting/erpVoucherPosting", () => ({
  erpRequestSourceId: () => "request-91",
  sessionPostingActor: () => ({ userId: "operator-1", username: "operator" }),
}));
vi.mock("../server/services/accounting/journalVoucherPosting", () => ({
  postJournalVoucherTx: h.postJournalVoucher,
  checkJournalVoucherInput: () => undefined,
  JournalVoucherInputError: class extends Error {},
}));
vi.mock("../server/routes/factoryWhatsappRoutes", () => ({
  checkAccountWhatsAppRule: async () => ({ prompt: false }),
}));
// These dependencies own the accounting transactions. The real route still
// decides which event to send, whether a replay is eligible, and when to send it.
vi.mock("../server/services/accounting/voucher/voucherWithEntriesCreate", () => ({
  createVoucherWithEntries: h.createWithEntries,
}));
vi.mock("../server/services/accounting/centralGenericVoucherCreate", () => ({
  postCentralGenericVoucherTx: h.postCentralVoucher,
}));
vi.mock("../server/edge/edgeVoucherOutbox", () => ({ captureEdgeVoucherTx: async () => undefined }));
vi.mock("../server/services/scheduler/overdueCustomerQuery", () => ({
  loadOverdueCustomerBalances: h.loadOverdueBalances,
}));

import { EVENT_TYPES } from "../client/src/pages/notification-settings/NotificationSettingsEventCatalog";
import { NOTIFICATION_EVENT_TYPES } from "../server/lib/notificationService";
import { notifyErpCommitted } from "../server/lib/erpLifecycleNotifications";
import { stockAdjustmentCreateHandler } from "../server/routes/fiscal-transfers/stockAdjustmentCreateHandler";
import { registerVoucherCreateRoutes } from "../server/routes/vouchers/voucherCreateRoutes";
import { registerCentralGenericVoucherCreateRoute } from "../server/routes/vouchers/centralGenericVoucherCreateRoute";
import { registerCentralJournalCreateRoute } from "../server/routes/vouchers/centralJournalCreateRoute";
import { registerVoucherJournalCreateRoutes } from "../server/routes/vouchers/registerVoucherJournalCreateRoutes";
import { runErpOverdueNotifications } from "../server/services/scheduler/erpOverdueNotifications";
import { pinnedDbClient } from "../server/lib/pinnedDbClient";

const voucherRoute = notificationRouteHarness(registerVoucherCreateRoutes);
const centralRoute = notificationRouteHarness(registerCentralGenericVoucherCreateRoute);
const activeJournalRoute = notificationRouteHarness(registerCentralJournalCreateRoute);
const optionalJournalRoute = notificationRouteHarness(registerVoucherJournalCreateRoutes);
const voucher = { id: 91, companyId: 4, voucherNumber: "JV-91", voucherType: "Journal", optional: false };
const stockResult = { voucher, adjustment: { id: 19, voucherId: 91 }, items: [] };
const stockInput = {
  voucher: { voucherNumber: "PRODUCTION-91", voucherDate: "2026-11-01" },
  locationId: 8,
  adjustmentType: "Production",
  items: [{ stockItemId: 5, quantity: 2, rate: 10 }],
};
const centralInput = {
  clientRequestId: "notification-contract-91",
  voucher: { voucherType: "Journal", voucherDate: "2026-11-01", currency: "USD" },
  entries: [
    { ledgerAccountId: 1, debitAmount: "10", creditAmount: "0" },
    { ledgerAccountId: 2, debitAmount: "0", creditAmount: "10" },
  ],
};
const withEntriesInput = {
  voucher: { voucherType: "Journal", voucherDate: "2026-11-01" },
  entries: centralInput.entries,
};
const journalInput = {
  clientRequestId: "notification-journal-91",
  voucherDate: "2026-11-01",
  entries: [
    { type: "DR", accountType: "ledger", accountId: 1, amount: "10" },
    { type: "CR", accountType: "ledger", accountId: 2, amount: "10" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.dispatch.mockReset().mockResolvedValue(undefined);
  h.selectResults.splice(0, h.selectResults.length, [{ id: 8, companyId: 4 }], [{ baseCurrency: "USD" }]);
  h.ruleCompanies.splice(0, h.ruleCompanies.length, { companyId: 4 });
  h.createStockAdjustmentWithVoucher.mockReset().mockResolvedValue(stockResult);
  h.createWithEntries.mockReset().mockResolvedValue({ createdVoucher: voucher, createdEntries: [] });
  h.postCentralVoucher.mockReset().mockResolvedValue({
    posted: { voucher, entries: [], replayed: false },
    clientRequestId: "notification-contract-91",
  });
  h.postBalancedVoucher.mockReset().mockResolvedValue({ voucher, entries: [], replayed: false });
  h.postJournalVoucher
    .mockReset()
    .mockResolvedValue({ voucher: { ...voucher, optional: true }, entries: [], replayed: false });
  h.transaction.mockReset().mockImplementation(async (callback: (tx: object) => Promise<unknown>) => callback({}));
  h.snapshotQuery.mockReset().mockResolvedValue({ rows: [] });
  h.releaseSnapshot.mockReset();
  h.connectSnapshot.mockReset().mockResolvedValue({ query: h.snapshotQuery, release: h.releaseSnapshot });
});
afterEach(() => vi.useRealTimers());

describe("ERP event registry and nonblocking dispatch", () => {
  it("makes every registered ERP event available for recipient configuration", () => {
    const configured = new Set<string>(EVENT_TYPES.map(({ id }) => id));
    const registered = Object.values(NOTIFICATION_EVENT_TYPES).filter((event) => event.startsWith("ERP_"));
    expect(registered.length).toBeGreaterThan(0);
    for (const event of registered) expect(configured.has(event)).toBe(true);
  });

  it("rejects invalid company/entity identities before dispatch", () => {
    for (const invalid of [undefined, null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      notifyErpCommitted("ERP_VOUCHER_POSTED", invalid, "voucher", 10, "user-1", "JV-10", "Posted");
      notifyErpCommitted("ERP_VOUCHER_POSTED", 5, "voucher", invalid, "user-1", "JV-10", "Posted");
    }
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("preserves company and actor while distinguishing retry identity from later edits", () => {
    notifyErpCommitted("ERP_CREDIT_NOTE_CREATED", 4, "voucher", 99, "user-2", "CN-99", "Created");
    notifyErpCommitted("ERP_CREDIT_NOTE_UPDATED", 4, "voucher", 99, "user-2", "CN-99", "Updated");
    expect(h.dispatch.mock.calls.map(([input]) => input)).toEqual([
      expect.objectContaining({
        companyId: 4,
        entityId: 99,
        triggeredByUserId: "user-2",
        idempotencyKey: "voucher:99",
      }),
      expect.objectContaining({ companyId: 4, eventType: "ERP_CREDIT_NOTE_UPDATED", idempotencyKey: undefined }),
    ]);
  });

  it("does not wait for delivery and contains rejected delivery promises", async () => {
    const delivery = deferred<undefined>();
    h.dispatch.mockReturnValueOnce(delivery.promise);
    expect(notifyErpCommitted("ERP_VOUCHER_POSTED", 4, "voucher", 91, null, "  JV-91  ", "Posted")).toBeUndefined();
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Posted: JV-91", triggeredByUserId: null })
    );
    delivery.reject(new Error("Delivery unavailable"));
    await Promise.resolve();
    expect(h.logger.error).toHaveBeenCalledWith(
      "[ERP Notification] unexpected dispatch error",
      expect.objectContaining({ companyId: 4, entityId: 91 })
    );
  });
});

describe("ERP notifications at real route success boundaries", () => {
  it("notifies normal stock adjustment creation only after its atomic storage operation resolves", async () => {
    const committed = deferred<typeof stockResult>();
    h.createStockAdjustmentWithVoucher.mockReturnValueOnce(committed.promise);
    const response = runNotificationHandler(stockAdjustmentCreateHandler, { body: stockInput });
    await vi.waitFor(() => expect(h.createStockAdjustmentWithVoucher).toHaveBeenCalledOnce());
    expect(h.dispatch).not.toHaveBeenCalled();
    committed.resolve(stockResult);
    expect(await response).toEqual({ status: 201, body: stockResult });
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "ERP_STOCK_ADJUSTMENT_CREATED",
        companyId: 4,
        entityType: "stock_adjustment",
        entityId: 19,
        triggeredByUserId: "operator-1",
        idempotencyKey: "stock_adjustment:19",
      })
    );
  });

  it("does not notify a stock adjustment that fails to commit", async () => {
    h.createStockAdjustmentWithVoucher.mockRejectedValueOnce(new Error("Atomic stock write failed"));
    expect(await runNotificationHandler(stockAdjustmentCreateHandler, { body: stockInput })).toMatchObject({
      status: 500,
    });
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it.each([
    [false, "ERP_VOUCHER_POSTED", "ERP voucher posted"],
    [true, "ERP_VOUCHER_CREATED", "ERP voucher created"],
  ])("classifies optional=%s voucher saves truthfully", async (optional, eventType, title) => {
    const saved = { ...voucher, optional };
    h.createWithEntries.mockResolvedValueOnce({ createdVoucher: saved, createdEntries: [] });
    expect(await voucherRoute("POST", "/api/vouchers/with-entries", { body: withEntriesInput })).toMatchObject({
      status: 200,
      body: { voucher: saved },
    });
    expect(h.dispatch).toHaveBeenCalledWith(expect.objectContaining({ eventType, title, entityId: 91, companyId: 4 }));
    expect(h.dispatch).toHaveBeenCalledOnce();
  });

  it("does not emit from a refused voucher workflow", async () => {
    h.createWithEntries.mockRejectedValueOnce(new PostingValidationError("POSTING_UNBALANCED", "Unbalanced"));
    expect(await voucherRoute("POST", "/api/vouchers/with-entries", { body: withEntriesInput })).toMatchObject({
      status: 400,
    });
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("keeps a successful response when notification delivery rejects", async () => {
    h.dispatch.mockRejectedValueOnce(new Error("Push unavailable"));
    expect(await voucherRoute("POST", "/api/vouchers/with-entries", { body: withEntriesInput })).toMatchObject({
      status: 200,
    });
  });

  it.each([false, true])("emits central posting only for a new commit (replayed=%s)", async (replayed) => {
    h.postCentralVoucher.mockResolvedValueOnce({
      posted: { voucher, entries: [], replayed },
      clientRequestId: "request-91",
    });
    expect(await centralRoute("POST", "/api/vouchers/with-entries", { body: centralInput })).toMatchObject({
      status: 200,
      body: { replayed },
    });
    expect(h.dispatch).toHaveBeenCalledTimes(replayed ? 0 : 1);
    if (!replayed)
      expect(h.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: "ERP_VOUCHER_POSTED", entityId: 91 })
      );
  });

  it("does not emit when a central posting transaction rolls back", async () => {
    h.transaction.mockRejectedValueOnce(new Error("Commit rejected"));
    expect(await centralRoute("POST", "/api/vouchers/with-entries", { body: centralInput })).toMatchObject({
      status: 500,
    });
    expect(h.dispatch).not.toHaveBeenCalled();
  });
});

describe("Journal creation notifications", () => {
  it.each([false, true])("notifies a new active journal but excludes replay=%s", async (replayed) => {
    h.postBalancedVoucher.mockResolvedValueOnce({ voucher, entries: [], replayed });
    expect(await activeJournalRoute("POST", "/api/vouchers/journal", { body: journalInput })).toMatchObject({
      status: 200,
      body: { replayed },
    });
    expect(h.dispatch).toHaveBeenCalledTimes(replayed ? 0 : 1);
    if (!replayed)
      expect(h.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "ERP_VOUCHER_POSTED",
          companyId: 4,
          entityId: 91,
          idempotencyKey: "voucher:91",
        })
      );
  });

  it.each([false, true])("notifies an optional journal as created but excludes replay=%s", async (replayed) => {
    h.selectResults.splice(0);
    h.postJournalVoucher.mockResolvedValueOnce({ voucher: { ...voucher, optional: true }, entries: [], replayed });
    expect(
      await optionalJournalRoute("POST", "/api/vouchers/journal", { body: { ...journalInput, optional: true } })
    ).toMatchObject({ status: 200, body: { voucher: { optional: true } } });
    expect(h.dispatch).toHaveBeenCalledTimes(replayed ? 0 : 1);
    if (!replayed)
      expect(h.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "ERP_VOUCHER_CREATED",
          companyId: 4,
          entityId: 91,
          title: "ERP voucher created",
        })
      );
  });

  it.each([false, true])("does not notify failed journal commits (optional=%s)", async (optional) => {
    h.transaction.mockRejectedValueOnce(new Error("Journal commit rejected"));
    const route = optional ? optionalJournalRoute : activeJournalRoute;
    expect(await route("POST", "/api/vouchers/journal", { body: { ...journalInput, optional } })).toMatchObject({
      status: 500,
    });
    expect(h.dispatch).not.toHaveBeenCalled();
  });
});

describe("overdue notification eligibility", () => {
  it("pins date and balance reads to one read-only snapshot and commits before delivery", async () => {
    const client = { query: h.snapshotQuery, release: h.releaseSnapshot };
    h.connectSnapshot.mockResolvedValueOnce(client);
    h.loadOverdueBalances.mockImplementationOnce(async () => {
      expect(pinnedDbClient()).toBe(client);
      return [
        {
          id: 77,
          legal_name: "Customer",
          payment_terms_days: 30,
          company_id: 4,
          net_balance: "30.00",
          earliest_invoice_date: "2026-01-05",
          latest_posted_debit_date: "2026-01-05",
        },
      ];
    });
    h.dispatch.mockImplementationOnce(async () => {
      expect(pinnedDbClient()).toBeNull();
      expect(h.snapshotQuery.mock.calls.map(([statement]) => statement)).toEqual([
        "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
        "COMMIT",
      ]);
      expect(h.releaseSnapshot).toHaveBeenCalledOnce();
    });
    expect(await runErpOverdueNotifications()).toBe(1);
    expect(h.dispatch).toHaveBeenCalledOnce();
  });

  it("rolls back and releases a failed snapshot without dispatch", async () => {
    h.loadOverdueBalances.mockRejectedValueOnce(new Error("Balance read failed"));
    await expect(runErpOverdueNotifications()).rejects.toThrow("Balance read failed");
    expect(h.snapshotQuery.mock.calls.map(([statement]) => statement)).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "ROLLBACK",
    ]);
    expect(h.releaseSnapshot).toHaveBeenCalledOnce();
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("uses the company's business date when UTC has already reached the next day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T00:15:00.000Z"));
    h.selectResults.splice(0, h.selectResults.length, [{ timezone: "America/Los_Angeles" }]);
    h.loadOverdueBalances.mockResolvedValueOnce([
      {
        id: 88,
        legal_name: "Customer",
        payment_terms_days: 30,
        company_id: 4,
        net_balance: "30.00",
        earliest_invoice_date: "2026-10-24",
        latest_posted_debit_date: "2026-10-24",
      },
    ]);
    expect(await runErpOverdueNotifications()).toBe(0);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("alerts only after the due date and only for a configured company", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T12:00:00.000Z"));
    const balance = { legal_name: "Customer", payment_terms_days: 23, company_id: 4, net_balance: "100.00" };
    h.loadOverdueBalances.mockResolvedValueOnce([
      { ...balance, id: 1, earliest_invoice_date: "2026-10-31", latest_posted_debit_date: "2026-10-31" },
      { ...balance, id: 2, earliest_invoice_date: "2026-11-01", latest_posted_debit_date: "2026-11-01" },
      { ...balance, id: 3, earliest_invoice_date: "2026-11-02", latest_posted_debit_date: "2026-11-02" },
      { ...balance, id: 4, company_id: 8, earliest_invoice_date: "2026-10-31", latest_posted_debit_date: "2026-10-31" },
    ]);
    expect(await runErpOverdueNotifications()).toBe(1);
    expect(h.dispatch).toHaveBeenCalledOnce();
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "ERP_INVOICE_OVERDUE",
        companyId: 4,
        entityId: 1,
        idempotencyKey: "customer:1:due:2026-11-23",
      })
    );
  });

  it("defers a fresh debit after settled historical debt and alerts when all posted debit dates are old", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T12:00:00.000Z"));
    const balance = {
      legal_name: "Customer",
      payment_terms_days: 30,
      company_id: 4,
      net_balance: "30.00",
      earliest_invoice_date: "2026-01-05",
    };
    h.loadOverdueBalances.mockResolvedValueOnce([
      // The January debit was fully paid; today's open balance is a new charge.
      { ...balance, id: 101, latest_posted_debit_date: "2026-11-20" },
      // Even the most recent posted debit is past its terms.
      { ...balance, id: 102, latest_posted_debit_date: "2026-10-01" },
      // An opening/cache balance alone cannot establish a posted charge age.
      { ...balance, id: 103, latest_posted_debit_date: null },
    ]);
    expect(await runErpOverdueNotifications()).toBe(1);
    expect(h.dispatch).toHaveBeenCalledOnce();
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "ERP_INVOICE_OVERDUE",
        entityId: 102,
        idempotencyKey: "customer:102:due:2026-10-31",
      })
    );
  });
});
