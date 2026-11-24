import { readFileSync } from "node:fs";
import { describe, expect, it, vi, beforeEach } from "vitest";

const source = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const events = [
  "ERP_VOUCHER_CREATED",
  "ERP_VOUCHER_POSTED",
  "ERP_VOUCHER_UPDATED",
  "ERP_VOUCHER_DELETED",
  "ERP_PAYMENT_POSTED",
  "ERP_RECEIPT_POSTED",
  "ERP_INVOICE_OVERDUE",
  "ERP_RECONCILIATION_ISSUE",
  "ERP_FX_REVALUATION_POSTED",
  "ERP_INTERCOMPANY_PAYMENT_POSTED",
  "ERP_CREDIT_NOTE_CREATED",
  "ERP_CREDIT_NOTE_UPDATED",
  "ERP_STOCK_ADJUSTMENT_CREATED",
  "ERP_STOCK_ADJUSTMENT_UPDATED",
  "ERP_PURCHASE_ORDER_IMPORTED",
  "ERP_PURCHASE_ORDER_UPDATED",
  "ERP_PURCHASE_ORDER_DELETED",
] as const;

const dispatchNotification = vi.fn(async (_opts: Record<string, unknown>) => {});
vi.mock("../server/lib/notificationService", () => ({ dispatchNotification }));

describe("Phase 3 ERP event catalogue and nonblocking emission", () => {
  beforeEach(() => dispatchNotification.mockClear());

  it("exposes all events in service, rules page, and inbox", () => {
    const service = source("server/lib/notificationService.ts");
    const rules = source("client/src/pages/NotificationSettingsEventCatalog.ts");
    const inbox = source("client/src/components/useNotificationsCenterState.ts");
    for (const event of events) {
      expect(service).toContain(event);
      expect(rules).toContain(event);
      expect(inbox).toContain(event);
    }
    expect(source("server/routes/notificationRoutes.ts")).toContain('typeFilter === "erp"');
  });

  it("refuses invalid company or entity, and never awaits business activity", async () => {
    const { notifyErpCommitted } = await import("../server/lib/erpLifecycleNotifications");
    notifyErpCommitted("ERP_VOUCHER_POSTED", null, "voucher", 10, "user-1", "JV-10", "Posted");
    notifyErpCommitted("ERP_VOUCHER_POSTED", 5, "voucher", 0, "user-1", "JV-10", "Posted");
    expect(dispatchNotification).not.toHaveBeenCalled();
    notifyErpCommitted("ERP_VOUCHER_POSTED", 5, "voucher", 10, "user-1", "JV-10", "Posted");
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 5,
        entityId: 10,
        eventType: "ERP_VOUCHER_POSTED",
        idempotencyKey: "voucher:10",
        triggeredByUserId: "user-1",
      })
    );
    expect(dispatchNotification).toHaveBeenCalledTimes(1);
  });

  it("deduplicates create/post events but permits later edit events", async () => {
    const { notifyErpCommitted } = await import("../server/lib/erpLifecycleNotifications");
    notifyErpCommitted("ERP_CREDIT_NOTE_CREATED", 4, "voucher", 99, "user-2", "CN-99", "Created");
    notifyErpCommitted("ERP_CREDIT_NOTE_UPDATED", 4, "voucher", 99, "user-2", "CN-99", "Updated");
    expect(dispatchNotification.mock.calls[0]?.[0]).toMatchObject({ idempotencyKey: "voucher:99" });
    expect(dispatchNotification.mock.calls[1]?.[0]).toMatchObject({ idempotencyKey: undefined });
  });

  it("wires notifications strictly after successful ERP operations", () => {
    const checks = [
      ["server/routes/vouchers/voucherCreateRoutes.ts", "res.json(voucher);"],
      ["server/routes/vouchers/centralGenericVoucherCreateRoute.ts", "res.json({"],
      ["server/routes/vouchers/centralPaymentReceiptCreateRoute.ts", "res.json({"],
      ["server/routes/vouchers/updateActiveJournal.ts", "res.json({ voucher:"],
      ["server/routes/vouchers/voucherJournalRoutes.ts", "res.json({ voucher:"],
      ["server/routes/vouchers/centralJournalLifecycleRoute.ts", "res.json({"],
      ["server/routes/vouchers/centralPaymentReceiptDeleteRoute.ts", "res.json({"],
      ["server/routes/vouchers/centralPaymentReceiptLifecycleRoute.ts", "res.json(corrected);"],
      ["server/routes/voucher-entries/delete.ts", 'res.json({ message: "Voucher deleted successfully" });'],
      ["server/routes/exchangeRateRoutes.ts", "res.json({ ...rate, fxRevaluation });"],
      ["server/routes/import/intercompany-phase4.ts", "return res.status(201).json(payment);"],
      ["server/routes/registerCreditNoteRoutesPart1.ts", "res.json({"],
      ["server/routes/registerCreditNoteRoutesPart3.ts", "res.json({ success: true"],
      ["server/routes/stockAdjustmentCreateHandler.ts", "return res.status(201).json(adjustment);"],
      ["server/routes/registerStockAdjustmentWasteRoutesPart1.ts", "res.json(updated);"],
      ["server/routes/import/po-import.ts", "res.json({"],
      ["server/routes/chatbotPoImportRoutes.ts", "res.json({"],
      ["server/routes/containers/containerFreightWriteRoutes.ts", "res.json(updatedPO);"],
      [
        "server/routes/containers/purchaseOrderDeleteRoute.ts",
        'res.json({ message: "Purchase order deleted successfully" });',
      ],
    ];
    const central = source("server/routes/vouchers/centralGenericVoucherCreateRoute.ts");
    expect(central).toContain("if (!posted.replayed)");
    expect(source("server/services/scheduler/scheduled-jobs.ts")).toContain("runErpOverdueNotifications");
    expect(source("server/services/scheduler/erpOverdueNotifications.ts")).toContain("idempotencyKey:");
    expect(source("server/routes/vouchers/centralPaymentReceiptCreateRoute.ts")).toContain("if (!posted.replayed)");
    expect(source("server/services/scheduler/erpOverdueNotifications.ts")).toContain(
      'eventType: "ERP_INVOICE_OVERDUE"'
    );
    expect(source("server/services/accounting/scheduledConvergenceReconciliation.ts")).toContain(
      'eventType: "ERP_RECONCILIATION_ISSUE"'
    );
    for (const [path, response] of checks) {
      const content = source(path);
      const emittedAt = content.indexOf("notifyErpCommitted(");
      const successAt = content.indexOf(response, emittedAt);
      expect(emittedAt, path).toBeGreaterThan(0);
      expect(successAt, path).toBeGreaterThan(emittedAt);
    }
  });
});
