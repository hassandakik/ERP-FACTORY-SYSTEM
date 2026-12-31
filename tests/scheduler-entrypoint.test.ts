import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  schedules: [] as Array<{ expression: string; tick: () => Promise<void>; options?: unknown }>,
  core: vi.fn(),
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

import { pool } from "../server/db";
import { logger } from "../server/lib/logger";

const original = process.env.ENABLE_SCHEDULERS;
const originalMixMonitor = process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED;

beforeEach(() => {
  h.schedules = [];
  for (const fn of [
    h.core,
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
});

afterEach(() => {
  if (original === undefined) delete process.env.ENABLE_SCHEDULERS;
  else process.env.ENABLE_SCHEDULERS = original;
  if (originalMixMonitor === undefined) delete process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED;
  else process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED = originalMixMonitor;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const load = () => import("../server/services/scheduler/index");

// The retail online-order ticks run their real jobs against PostgreSQL: a
// company of this suite holds an expired pending order, a 50-hour-old phone
// challenge and a WhatsApp delivery stuck in `sending`.
const DESTINATION_INSTANCE = "99999000001";
let companyId = 0;

beforeAll(async () => {
  const company = await pool.query<{ id: number }>(
    `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
    [`SCHED${Date.now().toString(36)}`]
  );
  companyId = company.rows[0].id;
});

afterAll(async () => {
  if (!companyId) return;
  await pool.query(`DELETE FROM retail_online_whatsapp_outbox WHERE company_id = $1`, [companyId]);
  await pool.query(`DELETE FROM retail_online_phone_challenges WHERE company_id = $1`, [companyId]);
  await pool.query(`DELETE FROM retail_online_orders WHERE company_id = $1`, [companyId]);
  await pool.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
});

/** A pending order; `expired` puts its 24-hour hold in the past. */
async function pendingOrder(expired: boolean): Promise<string> {
  const order = await pool.query<{ id: string }>(
    `INSERT INTO retail_online_orders
       (company_id, request_id, request_hash, customer_name, phone, area, fulfillment, created_at, expires_at)
     VALUES ($1, gen_random_uuid(), 'scheduler-test', 'Scheduler test', '+260971234567', 'Town', 'pickup',
             statement_timestamp() - interval '2 days',
             statement_timestamp() + CASE WHEN $2 THEN interval '-1 day' ELSE interval '1 day' END)
     RETURNING id`,
    [companyId, expired]
  );
  return order.rows[0].id;
}

async function orderStatus(orderId: string): Promise<string | undefined> {
  const row = await pool.query<{ status: string }>(
    `SELECT status FROM retail_online_orders WHERE company_id = $1 AND id = $2`,
    [companyId, orderId]
  );
  return row.rows[0]?.status;
}

/** A phone challenge created 50 hours ago (the purge keeps 49 hours). */
async function oldPhoneChallenge(): Promise<string> {
  const challenge = await pool.query<{ request_id: string }>(
    `INSERT INTO retail_online_phone_challenges (company_id, request_id, phone, code_hash, created_at, expires_at)
     VALUES ($1, gen_random_uuid(), '+260971234567', repeat('a', 64),
             statement_timestamp() - interval '50 hours', statement_timestamp() - interval '50 hours' + interval '5 minutes')
     RETURNING request_id`,
    [companyId]
  );
  return challenge.rows[0].request_id;
}

async function challengeExists(requestId: string): Promise<boolean> {
  const row = await pool.query(
    `SELECT 1 FROM retail_online_phone_challenges WHERE company_id = $1 AND request_id = $2`,
    [companyId, requestId]
  );
  return (row.rowCount ?? 0) > 0;
}

/** A WhatsApp delivery claimed ten minutes ago that never reported back. */
async function staleDelivery(orderId: string): Promise<void> {
  await pool.query(
    `INSERT INTO retail_online_whatsapp_outbox (company_id, order_id, message, state, chat_id, instance_id, attempts, started_at)
     VALUES ($1, $2, 'New order', 'sending', '260970000001@c.us', $3, 1, statement_timestamp() - interval '10 minutes')
     ON CONFLICT (company_id, order_id) DO UPDATE
       SET state = 'sending', finished_at = NULL, result_code = NULL, started_at = EXCLUDED.started_at`,
    [companyId, orderId, DESTINATION_INSTANCE]
  );
}

async function deliveryState(orderId: string): Promise<string | undefined> {
  const row = await pool.query<{ state: string }>(
    `SELECT state FROM retail_online_whatsapp_outbox WHERE company_id = $1 AND order_id = $2`,
    [companyId, orderId]
  );
  return row.rows[0]?.state;
}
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
      ["45 23 * * *", { timezone: "Asia/Beirut" }],
      ["*/15 * * * *", undefined],
      ["35 1 * * *", { timezone: "UTC" }],
    ]);
    expect(logger.info).toHaveBeenCalledWith(
      "Location stock WhatsApp scheduler registered",
      expect.objectContaining({ jobs: expect.arrayContaining(["factoryStockJournal(23:45 Beirut daily)"]) })
    );

    // Each tick loads its job module lazily and runs it. The idempotency claim
    // reaper writes to PostgreSQL; tests/idempotency-claim-reaper.test.ts covers it.
    const expiredOrder = await pendingOrder(true);
    const challenge = await oldPhoneChallenge();
    for (const schedule of h.schedules.filter((s) => s.expression !== REAPER)) await schedule.tick();
    expect(h.locationStock).toHaveBeenCalledTimes(1);
    expect(h.customMessages).toHaveBeenCalledTimes(1);
    expect(h.propertiesStatements).toHaveBeenCalledTimes(1);
    // The retail expiry tick expired the overdue order and purged the old challenge.
    expect(await orderStatus(expiredOrder)).toBe("expired");
    expect(await challengeExists(challenge)).toBe(false);
    expect(h.factoryStock).toHaveBeenCalledTimes(1);
    expect(h.mixIntegrity).toHaveBeenCalledTimes(1);
  });

  it("runs the lazy retail WhatsApp tick only when enabled and respects scheduler disable", async () => {
    vi.stubEnv("RETAIL_ONLINE_WHATSAPP_ENABLED", "true");
    vi.stubEnv("RETAIL_ONLINE_ORDER_COMPANIES", String(companyId));
    vi.stubEnv(
      "RETAIL_ONLINE_WHATSAPP_DESTINATIONS",
      JSON.stringify({ [companyId]: { instanceId: DESTINATION_INSTANCE, chatId: "260970000001@c.us" } })
    );
    vi.stubEnv("ENABLE_SCHEDULERS", "true");
    vi.resetModules();
    const { startScheduler } = await load();
    startScheduler();
    expect(h.schedules).toHaveLength(8);
    // The worker's first step closes deliveries left in `sending` by a crash.
    const order = await pendingOrder(false);
    await staleDelivery(order);
    await h.schedules[1].tick();
    expect(await deliveryState(order)).toBe("uncertain");
    vi.stubEnv("ENABLE_SCHEDULERS", "false");
    await staleDelivery(order);
    await h.schedules[1].tick();
    expect(await deliveryState(order)).toBe("sending");
  });

  it("supports disabling the nightly mix monitor independently", async () => {
    process.env.FACTORY_MIX_INTEGRITY_MONITOR_ENABLED = "false";
    delete process.env.ENABLE_SCHEDULERS;
    // The entrypoint registers once per process: start a fresh copy of it.
    vi.resetModules();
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
    const expiredOrder = await pendingOrder(true);
    for (const schedule of h.schedules.filter((s) => s.expression !== REAPER)) await schedule.tick();
    expect(await orderStatus(expiredOrder)).toBe("expired");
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
