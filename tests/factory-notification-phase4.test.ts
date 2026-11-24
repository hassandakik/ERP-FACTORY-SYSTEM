import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { dispatchNotification } = vi.hoisted(() => ({
  dispatchNotification: vi.fn(async (_opts: Record<string, unknown>) => {}),
}));
vi.mock("../server/lib/notificationService", () => ({ dispatchNotification }));

const eventSources = [
  ["FACTORY_BALES_FINALIZED", "server/routes/factory/bales/balesFinalizeRoutes.ts"],
  ["FACTORY_MIX_BATCH_CREATED", "server/routes/factory/mix-batches/create.ts"],
  ["FACTORY_MIX_BATCH_COMPLETED", "server/routes/factory/mix-batches/finalize-delete.ts"],
  ["FACTORY_DISPATCH_TRIP_CREATED", "server/routes/factory/customer-orders/loadingDispatchRoutes.ts"],
  ["FACTORY_DISPATCH_TRIP_CLOSED", "server/routes/factory/customer-orders/loadingDispatchLifecycleRoutes.ts"],
  ["FACTORY_DISPATCH_TRIP_REOPENED", "server/routes/factory/customer-orders/loadingDispatchLifecycleRoutes.ts"],
  ["FACTORY_DISPATCH_TRIP_POSTED", "server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts"],
  ["FACTORY_DISPATCH_TRIP_REVERSED", "server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts"],
  ["FACTORY_ATTENDANCE_UPDATED", "server/routes/registerFactoryAttendanceRoutesPart1.ts"],
] as const;

describe("Factory notification Phase 4", () => {
  beforeEach(() => dispatchNotification.mockClear());

  it("registers every event in dispatch service, company-level settings and bell inbox", () => {
    const registry = source("server/lib/notificationService.ts");
    const settings = source("client/src/pages/NotificationSettings.tsx");
    const inbox = source("client/src/components/useNotificationsCenterState.ts");
    for (const [eventType, path] of eventSources) {
      expect(registry, eventType).toContain(eventType);
      expect(settings, eventType).toContain(eventType);
      expect(inbox, eventType).toContain(eventType);
      expect(source(path), path).toContain(eventType);
    }
    expect(source("server/routes/notificationRoutes.ts")).toContain('typeFilter === "factory"');
  });

  it("does not notify for absent company or invalid entity ID", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    notifyFactoryCommitted({ eventType: "FACTORY_MIX_BATCH_CREATED", companyId: null,
      entityType: "factory_mix_batch", entityId: 7, reference: "B7", title: "Created" });
    notifyFactoryCommitted({ eventType: "FACTORY_MIX_BATCH_CREATED", companyId: 3,
      entityType: "factory_mix_batch", entityId: -1, reference: "B7", title: "Created" });
    expect(dispatchNotification).not.toHaveBeenCalled();
  });

  it("keys signed trip transitions by revision and keeps edits independently deduplicated", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    notifyFactoryCommitted({ eventType: "FACTORY_DISPATCH_TRIP_POSTED",
      companyId: 3, entityType: "factory_loading_dispatch", entityId: 8,
      revision: 2, reference: "Trip #8", title: "Posted" });
    notifyFactoryCommitted({ eventType: "FACTORY_ATTENDANCE_UPDATED",
      companyId: 3, entityType: "factory_attendance", entityId: 11,
      isUpdate: true, reference: "3 rows", title: "Updated" });
    expect(dispatchNotification.mock.calls[0]?.[0]).toMatchObject({
      companyId: 3, entityId: 8, idempotencyKey: "factory_loading_dispatch:8:2",
    });
    expect(dispatchNotification.mock.calls[1]?.[0]).toMatchObject({
      companyId: 3, entityId: 11, idempotencyKey: undefined,
    });
  });

  it("only emits after successful committed Factory actions, without posting changes", () => {
    const markerChecks = [
      ["server/routes/factory/mix-batches/create.ts", "res.json(result);"],
      ["server/routes/factory/mix-batches/finalize-delete.ts", "res.json(updated);"],
      ["server/routes/factory/customer-orders/loadingDispatchRoutes.ts", "return res.status(201).json(created.dispatch);"],
      ["server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts", "return res.json(result);"],
      ["server/routes/registerFactoryAttendanceRoutesPart1.ts", "res.json({ success: true, count: records.length });"],
    ] as const;
    for (const [path, response] of markerChecks) {
      const s = source(path);
      expect(s.indexOf("notifyFactoryCommitted("), path).toBeGreaterThan(0);
      expect(s.lastIndexOf(response), path).toBeGreaterThan(s.indexOf("notifyFactoryCommitted("));
    }
    const trip = source("server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts");
    expect(trip).toContain("if (!result.replayed)");
  });
});
