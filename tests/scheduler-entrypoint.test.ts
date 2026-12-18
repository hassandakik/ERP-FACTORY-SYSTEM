import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  schedules: [] as Array<{ expression: string; tick: () => Promise<void>; options?: unknown }>,
  core: vi.fn(),
  expire: vi.fn(),
  onlineWhatsApp: vi.fn(),
  locationStock: vi.fn(),
  customMessages: vi.fn(),
  propertiesStatements: vi.fn(),
  factoryStock: vi.fn(),
  mixIntegrity: vi.fn(),
  recover: vi.fn(),
  manual: vi.fn(),
}));

vi.mock("node-cron", () => ({
  default: {
    schedule: (expression: string, tick: () => Promise<void>, options?: unknown) => {
      h.schedules.push({ expression, tick, options });
    },
  },
}));
vi.mock("../server/services/scheduler/scheduled-jobs", () => ({ startScheduler: () => h.core() }));
vi.mock("../server/services/scheduler/location-stock-report", () => ({
  checkAndRunLocationStockReports: () => h.locationStock(),
}));
vi.mock("../server/services/scheduledWhatsAppMessages", () => ({
  runScheduledWhatsAppMessages: () => h.customMessages(),
}));
vi.mock("../server/services/propertiesAccountStatementWhatsApp", () => ({
  runScheduledPropertiesWaStatements: () => h.propertiesStatements(),
}));
vi.mock("../server/services/accounting/perpetualInventory/factoryStockJournal", () => ({
  runFactoryStockJournals: () => h.factoryStock(),
}));
vi.mock("../server/services/factory/mix-integrity-monitor/mixIntegrityMonitor", () => ({
  runScheduledFactoryMixIntegrityMonitoring: () => h.mixIntegrity(),
}));
vi.mock("../server/services/scheduler/daily-export-state", () => ({
  checkAndRecoverDailyExport: () => h.recover(),
}));
vi.mock("../server/services/scheduler/maintenance", () => ({
  triggerDailyWhatsAppSendNow: (...args: unknown[]) => h.manual(...args),
}));

import { logger } from "../server/lib/logger";

/**
 * The retail ticks load their job modules lazily. Spy on the instances the
 * scheduler will import; after vi.resetModules() those are fresh copies, so
 * the spies are installed again.
 */
async function spyOnRetailJobs() {
  const [orders, phoneVerification, whatsAppWorker] = await Promise.all([
    import("../server/services/retail/onlineOrders"),
    import("../server/services/retail/onlineOrderPhoneVerification"),
    import("../server/services/retail/onlineOrderWhatsAppWorker"),
  ]);
  vi.spyOn(orders, "expireOnlineOrders").mockImplementation(async () => {
    h.expire();
    return 0;
  });
  vi.spyOn(phoneVerification, "purgeOldPhoneChallenges").mockResolvedValue(undefined);
  vi.spyOn(whatsAppWorker, "runOrderNotificationTick").mockImplementation(async () => {
    h.onlineWhatsApp();
    return 0;
  });
}

const original = process.env.ENABLE_SCHEDULERS;
const originalMixMonitor = process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED;

beforeEach(async () => {
  h.schedules = [];
  for (const fn of [
    h.core,
    h.expire,
    h.onlineWhatsApp,
    h.locationStock,
    h.customMessages,
    h.propertiesStatements,
    h.factoryStock,
    h.mixIntegrity,
    h.recover,
    h.manual,
  ])
    fn.mockReset();
  h.mixIntegrity.mockResolvedValue({ failed: 0 });
  delete process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED;
  vi.spyOn(logger, "info").mockImplementation(() => logger);
  await spyOnRetailJobs();
});

afterEach(() => {
  if (original === undefined) delete process.env.ENABLE_SCHEDULERS;
  else process.env.ENABLE_SCHEDULERS = original;
  if (originalMixMonitor === undefined) delete process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED;
  else process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED = originalMixMonitor;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const load = async () => {
  const onlineOrderPhoneVerification = await import("../server/services/retail/onlineOrderPhoneVerification");
  vi.spyOn(onlineOrderPhoneVerification, "purgeOldPhoneChallenges").mockImplementation(vi.fn());
  const onlineOrders = await import("../server/services/retail/onlineOrders");
  vi.spyOn(onlineOrders, "expireOnlineOrders").mockImplementation(vi.fn().mockImplementation(() => h.expire()));
  const onlineOrderWhatsAppWorker = await import("../server/services/retail/onlineOrderWhatsAppWorker");
  vi.spyOn(onlineOrderWhatsAppWorker, "runOrderNotificationTick").mockImplementation(
    vi.fn().mockImplementation(() => h.onlineWhatsApp())
  );
  return import("../server/services/scheduler/index");
};
const REAPER = "*/15 * * * *";

describe("scheduler entrypoint", () => {
  it("is enabled unless explicitly switched off", async () => {
    const { schedulersEnabled } = await load();
    expect(schedulersEnabled({})).toBe(true);
    expect(schedulersEnabled({ ENABLE_SCHEDULERS: "true" })).toBe(true);
    expect(schedulersEnabled({ ENABLE_SCHEDULERS: "0" })).toBe(true);
    expect(schedulersEnabled({ ENABLE_SCHEDULERS: "false" })).toBe(false);
  });

  it("registers nothing when schedulers are disabled", async () => {
    process.env.ENABLE_SCHEDULERS = "false";
    const { startScheduler } = await load();
    startScheduler();
    expect(h.core).not.toHaveBeenCalled();
    expect(h.schedules).toEqual([]);
    expect(logger.info).toHaveBeenCalledWith("Schedulers disabled; cron registration skipped", {
      module: "scheduler",
      action: "start",
    });
  });

  it("registers the core jobs and seven lazy ticks once", async () => {
    delete process.env.ENABLE_SCHEDULERS;
    const { startScheduler } = await load();
    startScheduler();
    startScheduler();
    expect(h.core).toHaveBeenCalledTimes(2);
    expect(h.schedules.map((s) => [s.expression, s.options])).toEqual([
      ["* * * * *", undefined],
      ["* * * * *", undefined],
      ["* * * * *", undefined],
      ["* * * * *", undefined],
      ["45 23 * * *", { timezone: "UTC" }],
      ["*/15 * * * *", undefined],
      ["35 1 * * *", { timezone: "UTC" }],
    ]);
    expect(logger.info).toHaveBeenCalledWith(
      "Location stock WhatsApp scheduler registered",
      expect.objectContaining({ jobs: expect.arrayContaining(["factoryStockJournal(23:45 UTC daily)"]) })
    );

    // Each tick loads its job module lazily and runs it. The idempotency claim
    // reaper writes to PostgreSQL; tests/idempotency-claim-reaper.test.ts covers it.
    for (const schedule of h.schedules.filter((s) => s.expression !== REAPER)) await schedule.tick();
    expect(h.locationStock).toHaveBeenCalledTimes(1);
    expect(h.customMessages).toHaveBeenCalledTimes(1);
    expect(h.propertiesStatements).toHaveBeenCalledTimes(1);
    expect(h.expire).toHaveBeenCalledTimes(1);
    expect(h.factoryStock).toHaveBeenCalledTimes(1);
    expect(h.mixIntegrity).toHaveBeenCalledTimes(1);
  });

  it("runs the lazy retail WhatsApp tick only when enabled and respects scheduler disable", async () => {
    vi.stubEnv("RETAIL_ONLINE_WHATSAPP_ENABLED", "true");
    vi.stubEnv("ENABLE_SCHEDULERS", "true");
    vi.resetModules();
    await spyOnRetailJobs();
    const { startScheduler } = await load();
    startScheduler();
    expect(h.schedules).toHaveLength(8);
    await h.schedules[1].tick();
    expect(h.onlineWhatsApp).toHaveBeenCalledTimes(1);
    vi.stubEnv("ENABLE_SCHEDULERS", "false");
    await h.schedules[1].tick();
    expect(h.onlineWhatsApp).toHaveBeenCalledTimes(1);
  });

  it("supports disabling the nightly mix monitor independently", async () => {
    process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED = "false";
    delete process.env.ENABLE_SCHEDULERS;
    // The entrypoint registers once per process: start a fresh copy of it.
    vi.resetModules();
    await spyOnRetailJobs();
    const { startScheduler } = await load();
    startScheduler();
    expect(h.schedules.map((s) => s.expression)).toEqual([
      "* * * * *",
      "* * * * *",
      "* * * * *",
      "* * * * *",
      "45 23 * * *",
      REAPER,
    ]);
    for (const schedule of h.schedules.filter((s) => s.expression !== REAPER)) await schedule.tick();
    expect(h.expire).toHaveBeenCalledTimes(1);
    expect(h.factoryStock).toHaveBeenCalledTimes(1);
    expect(h.mixIntegrity).not.toHaveBeenCalled();
  });

  it("delegates recovery and the manual WhatsApp send to their modules", async () => {
    const { checkAndRecoverDailyExport, triggerDailyWhatsAppSendNow } = await load();
    h.manual.mockResolvedValue({ message: "sent" });
    await checkAndRecoverDailyExport();
    expect(h.recover).toHaveBeenCalledTimes(1);
    await expect(triggerDailyWhatsAppSendNow("2026-01-01", "2026-02-01")).resolves.toEqual({ message: "sent" });
    expect(h.manual).toHaveBeenCalledWith("2026-01-01", "2026-02-01");
  });
});
