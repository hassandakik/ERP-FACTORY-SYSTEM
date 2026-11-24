import { beforeEach, describe, expect, it, vi } from "vitest";

const { dispatchNotification } = vi.hoisted(() => ({
  dispatchNotification: vi.fn(async (_opts: Record<string, unknown>) => {}),
}));
vi.mock("../server/lib/notificationService", () => ({ dispatchNotification }));

describe("Phase 4 Factory notification emission", () => {
  beforeEach(() => dispatchNotification.mockReset().mockResolvedValue(undefined));

  it("fails closed when the source company or entity identity is missing", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    for (const companyId of [undefined, null, 0, -1, 1.5]) {
      notifyFactoryCommitted({
        eventType: "FACTORY_MIX_BATCH_CREATED",
        companyId,
        entityType: "factory_mix_batch",
        entityId: 7,
        reference: "MIX-7",
        title: "Created",
      });
    }
    for (const entityId of [undefined, null, 0, -1, 2.5]) {
      notifyFactoryCommitted({
        eventType: "FACTORY_DISPATCH_TRIP_CREATED",
        companyId: 3,
        entityType: "factory_loading_dispatch",
        entityId,
        reference: "Trip-1",
        title: "Created",
      });
    }
    expect(dispatchNotification).not.toHaveBeenCalled();
  });

  it("identifies signed trip transitions by immutable revision", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    notifyFactoryCommitted({
      eventType: "FACTORY_DISPATCH_TRIP_POSTED",
      companyId: 3,
      entityType: "factory_loading_dispatch",
      entityId: 8,
      revision: 2,
      userId: "operator",
      reference: "Trip-8",
      title: "Posted",
    });
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "FACTORY_DISPATCH_TRIP_POSTED",
        companyId: 3,
        entityId: 8,
        triggeredByUserId: "operator",
        idempotencyKey: "factory_loading_dispatch:8:2",
      })
    );
  });

  it("supports repeated attendance edits while limiting reference length", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    notifyFactoryCommitted({
      eventType: "FACTORY_ATTENDANCE_UPDATED",
      companyId: 3,
      entityType: "factory_attendance",
      entityId: 10,
      reference: "x".repeat(300),
      title: "Attendance",
      isUpdate: true,
    });
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: undefined,
        message: `Attendance: ${"x".repeat(100)}`,
      })
    );
  });

  it("ignores invalid revisions and never propagates notification delivery failures", async () => {
    const { notifyFactoryCommitted } = await import("../server/lib/factoryLifecycleNotifications");
    notifyFactoryCommitted({
      eventType: "FACTORY_DISPATCH_TRIP_REVERSED",
      companyId: 3,
      entityType: "factory_loading_dispatch",
      entityId: 8,
      revision: -1,
      reference: "Trip-8",
      title: "Reversed",
    });
    expect(dispatchNotification).not.toHaveBeenCalled();
    dispatchNotification.mockRejectedValueOnce(new Error("Temporary push failure"));
    expect(() =>
      notifyFactoryCommitted({
        eventType: "FACTORY_MIX_BATCH_CREATED",
        companyId: 3,
        entityType: "factory_mix_batch",
        entityId: 8,
        reference: "MIX-8",
        title: "Created",
      })
    ).not.toThrow();
    await Promise.resolve();
  });
});
