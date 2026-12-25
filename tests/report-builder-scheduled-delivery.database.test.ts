/**
 * Scheduled reports from the schedule screen to the recipient's phone: set up
 * through the API, run by the configured automation, delivered to a local
 * stand-in for the WhatsApp provider.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runConfiguredReportAutomation } from "../server/services/reportBuilder/automation-runtime/automationRuntime";
import { startGreenApiFake, type GreenApiFake } from "./helpers/greenApiFake";
import { rowInserter } from "./helpers/insertRow";
import { reportPilot, reportVolume } from "./helpers/reportBuilderPilot";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const INSTANCE = "1234567890";
const TOKEN = "synthetic-token-000001";
const CHAT = "96170000001@c.us";
const TOMORROW = () => new Date(Date.now() + 86400000).toISOString();
/**
 * A daily time half a day away. `makeDue` moves the due time to an hour ago, so a
 * daily time that fell within the last hour would leave a second occurrence due.
 */
const HALF_A_DAY_AWAY = () => new Date(Date.now() + 43200000).toISOString().slice(11, 16);
const NOTHING = { principals: 0, queued: 0, validated: 0, accepted: 0, delivered: 0, removed: 0, errors: 0 };
let volume: Awaited<ReturnType<typeof reportVolume>>;
let provider: GreenApiFake;

beforeAll(async () => {
  volume = await reportVolume();
});
afterAll(() => volume.remove());
beforeEach(async () => {
  volume.enable();
  for (const flag of ["ENABLE_SCHEDULERS", "REPORT_BUILDER_SCHEDULER_ENABLED", "REPORT_BUILDER_DELIVERY_ENABLED"])
    vi.stubEnv(flag, "true");
  provider = await startGreenApiFake();
});
afterEach(async () => {
  await provider.close();
  vi.unstubAllEnvs();
});

/** A published report on an enabled daily schedule that was due an hour ago, approved for one recipient. */
async function scheduled(w: FactoryWorld) {
  await w.setRole("Developer");
  const api = reportPilot(w);
  const report = await api.publish("Daily summary");
  const created = await api.ok("recipients/create", { name: "Owner phone", kind: "individual", chatId: CHAT });
  const recipient = await api.ok("recipients/enabled", {
    recipientId: created.id,
    expectedUpdatedAt: created.updatedAt,
    enabled: true,
  });
  const plan = {
    name: "Every morning",
    timezone: "UTC",
    recurrence: { frequency: "daily", time: HALF_A_DAY_AWAY() },
    ...report,
  };
  let schedule = await api.ok("schedules/create", plan);
  const saved = await api.ok("recipients/schedule-save", {
    templateId: report.templateId,
    scheduleId: schedule.id,
    expectedUpdatedAt: schedule.updatedAt,
    recipientIds: [recipient.id],
  });
  const enable = () =>
    api.call("schedules/enabled", {
      scheduleId: schedule.id,
      templateId: report.templateId,
      expectedUpdatedAt: saved.schedule.updatedAt,
      enabled: true,
    });
  const approve = (change: Record<string, unknown> = {}, rule: Record<string, unknown> = {}) =>
    volume.writePolicy({
      version: 1,
      owners: [
        {
          companyId: w.companyId,
          sender: { settingsId: 2, instanceId: INSTANCE },
          maintenance: true,
          grants: [
            {
              principalUserId: w.userId,
              ...report,
              sourceCompanyIds: [],
              expiresAt: TOMORROW(),
              recipients: [{ recipientId: recipient.id, chatId: CHAT, approvedRevision: recipient.updatedAt }],
              ...rule,
            },
          ],
          ...change,
        },
      ],
    });
  await w.q("DELETE FROM whatsapp_settings WHERE id=2");
  await rowInserter(w.one)("whatsapp_settings", { id: 2, instance_id: INSTANCE, api_token: TOKEN, enabled: true });
  const makeDue = async () => {
    schedule = (await enable()).body;
    expect(schedule.enabled).toBe(true);
    await w.q("UPDATE report_schedules SET next_run_at=now()-interval '1 hour' WHERE id=$1", [schedule.id]);
  };
  const deliveries = () =>
    w.q<{ id: string; state: string; provider_message_id: string | null }>(
      "SELECT id, state, provider_message_id FROM report_deliveries WHERE company_id=$1",
      [w.companyId]
    );
  /** What the queue waits for: a retry or a new receipt check whose time has come. */
  const later = () =>
    w.q("UPDATE report_deliveries SET next_attempt_at=now()-interval '1 minute' WHERE company_id=$1", [w.companyId]);
  return { api, report, recipient, enable, approve, makeDue, deliveries, later };
}

const receipt = (over: Record<string, unknown> = {}) => ({
  type: "outgoing",
  typeMessage: "documentMessage",
  sendByApi: true,
  idMessage: "MSG-000001",
  chatId: CHAT,
  statusMessage: "delivered",
  ...over,
});

describe("scheduled report delivery", () => {
  it("runs an approved schedule, sends the workbook once and records the delivery receipt", async () => {
    await withFactoryWorld(async (w) => {
      const s = await scheduled(w);
      await volume.writePolicy({ version: 1, owners: [] });
      expect((await s.enable()).body.code).toBe("FORBIDDEN");
      expect(await runConfiguredReportAutomation()).toEqual(NOTHING);
      await s.approve();
      await s.makeDue();

      let filename = "";
      provider.reply("sendFileByUpload", (body) => {
        filename = /filename="(report-[\d-]+\.xlsx)"/.exec(body)?.[1] ?? "";
        return { status: 200, body: { idMessage: "MSG-000001" } };
      });
      provider.reply("getMessage", () => ({
        status: 200,
        body: receipt({ fileName: filename, statusMessage: "sent" }),
      }));
      expect(await runConfiguredReportAutomation()).toEqual({
        ...NOTHING,
        principals: 1,
        queued: 1,
        validated: 1,
        accepted: 1,
      });
      const upload = provider.calls.filter((call) => call.method === "sendFileByUpload");
      expect(upload).toHaveLength(1);
      expect(upload[0].path).toBe(`/waInstance${INSTANCE}/sendFileByUpload/${TOKEN}`);
      expect(upload[0].body).toContain(CHAT);
      expect(filename).toMatch(/^report-\d{4}-\d{2}-\d{2}\.xlsx$/);
      expect(await s.deliveries()).toMatchObject([{ state: "accepted", provider_message_id: "MSG-000001" }]);

      provider.reply("getMessage", () => ({ status: 200, body: receipt({ fileName: filename }) }));
      expect(await runConfiguredReportAutomation()).toMatchObject({ accepted: 0, delivered: 0 });
      await s.later();
      expect(await runConfiguredReportAutomation()).toMatchObject({ accepted: 0, delivered: 1, errors: 0 });
      expect(await s.deliveries()).toMatchObject([{ state: "delivered" }]);
      expect(provider.calls.filter((call) => call.method === "sendFileByUpload")).toHaveLength(1);
      const audit = await w.q<{ action: string }>(
        "SELECT action FROM report_audit_events WHERE company_id=$1 AND entity_type='report-delivery' ORDER BY created_at, id",
        [w.companyId]
      );
      expect(audit.map((row) => row.action)).toContain("delivery-confirmed");
    });
  });

  it("does not believe a receipt for another message, another file or from another sender", async () => {
    await withFactoryWorld(async (w) => {
      const s = await scheduled(w);
      await s.approve();
      await s.makeDue();
      provider.reply("sendFileByUpload", () => ({ status: 200, body: { idMessage: "MSG-000001" } }));
      const unproven = async () => {
        await s.later();
        expect(await runConfiguredReportAutomation()).toMatchObject({ delivered: 0 });
        expect(await s.deliveries()).toMatchObject([{ state: "accepted" }]);
      };
      await unproven();
      for (const body of [
        receipt({ fileName: "report-2020-01-01.xlsx" }),
        receipt({ idMessage: "MSG-9" }),
        "not json",
      ]) {
        provider.reply("getMessage", () => ({ status: 200, body }));
        await unproven();
      }
      provider.reply("getMessage", () => ({ status: 200, body: "x".repeat(70000) }));
      await unproven();
      const asked = provider.calls.length;
      await w.q("UPDATE whatsapp_settings SET enabled=false WHERE id=2");
      await unproven();
      expect(provider.calls).toHaveLength(asked);
    });
  });

  it("keeps a refused upload for a retry and never resends one with an unknown outcome", async () => {
    await withFactoryWorld(async (w) => {
      const s = await scheduled(w);
      await s.approve();
      await s.makeDue();
      await w.q("UPDATE whatsapp_settings SET api_token='short' WHERE id=2");
      expect(await runConfiguredReportAutomation()).toMatchObject({ validated: 1, accepted: 0, errors: 1 });
      expect(await s.deliveries()).toMatchObject([{ state: "queued" }]);
      expect(provider.calls).toEqual([]);

      await w.q("UPDATE whatsapp_settings SET api_token=$1 WHERE id=2", [TOKEN]);
      provider.reply("sendFileByUpload", () => ({ status: 400, body: { message: "bad" } }));
      await s.later();
      expect(await runConfiguredReportAutomation()).toMatchObject({ accepted: 0 });
      const [failed] = await s.deliveries();
      expect(failed.state).toBe("failed");
      const [{ id: runId }] = await w.q<{ id: string }>(
        "SELECT id FROM report_runs WHERE company_id=$1 AND mode='scheduled'",
        [w.companyId]
      );
      const listed = await s.api.ok("deliveries/list", { runId });
      expect(listed).toMatchObject([{ id: failed.id, state: "failed", providerMessageId: null }]);
      expect(
        await w.q("SELECT outcome, error_code FROM report_delivery_attempts WHERE delivery_id=$1", [failed.id])
      ).toEqual([{ outcome: "failed", error_code: "HTTP_400" }]);
      await s.api.ok("deliveries/retry", { deliveryId: failed.id, runId });
      provider.reply("sendFileByUpload", () => ({ status: 503, body: "busy" }));
      await s.later();
      await runConfiguredReportAutomation();
      expect(await s.deliveries()).toMatchObject([{ state: "uncertain" }]);
      const sent = provider.calls.length;
      await s.later();
      await runConfiguredReportAutomation();
      expect(provider.calls).toHaveLength(sent);
      expect(await s.api.refused("deliveries/retry", { deliveryId: failed.id, runId })).toMatch(/^409 /);
    });
  });

  it("blocks a queued report whose recipient was switched off and closes an interrupted upload as unknown", async () => {
    await withFactoryWorld(async (w) => {
      const s = await scheduled(w);
      await s.approve();
      await s.makeDue();
      await w.q("UPDATE whatsapp_settings SET enabled=false WHERE id=2");
      expect(await runConfiguredReportAutomation()).toMatchObject({ validated: 1, errors: 1 });
      const [queued] = await s.deliveries();
      await rowInserter(w.one)("report_delivery_attempts", {
        company_id: w.companyId,
        delivery_id: queued.id,
        attempt_no: 1,
        outcome: "started",
      });
      await w.q(
        `UPDATE report_deliveries SET state='sending', claim_token=gen_random_uuid(),
                claim_expires_at=now()-interval '1 minute' WHERE id=$1`,
        [queued.id]
      );
      await runConfiguredReportAutomation();
      expect(await s.deliveries()).toMatchObject([{ state: "uncertain" }]);
      expect(
        await w.q("SELECT outcome, error_code FROM report_delivery_attempts WHERE delivery_id=$1", [queued.id])
      ).toEqual([{ outcome: "uncertain", error_code: "SEND_LEASE_EXPIRED" }]);

      await w.q("DELETE FROM report_delivery_attempts WHERE delivery_id=$1", [queued.id]);
      await w.q("UPDATE report_deliveries SET state='queued', next_attempt_at=now()-interval '1 minute' WHERE id=$1", [
        queued.id,
      ]);
      await s.api.ok("recipients/enabled", {
        recipientId: s.recipient.id,
        expectedUpdatedAt: s.recipient.updatedAt,
        enabled: false,
      });
      await w.q("UPDATE whatsapp_settings SET enabled=true WHERE id=2");
      await runConfiguredReportAutomation();
      expect(await s.deliveries()).toMatchObject([{ state: "blocked" }]);
      expect(provider.calls).toEqual([]);
    });
  });

  it("stops when the approval lapses, the recipient changes or the switches are off", async () => {
    await withFactoryWorld(async (w) => {
      const s = await scheduled(w);
      await s.approve();
      await s.makeDue();
      vi.stubEnv("REPORT_BUILDER_DELIVERY_ENABLED", "false");
      expect(await runConfiguredReportAutomation()).toMatchObject({ principals: 1, validated: 1, accepted: 0 });
      vi.stubEnv("REPORT_BUILDER_DELIVERY_ENABLED", "true");
      await s.approve({}, { expiresAt: new Date(Date.now() - 1000).toISOString() });
      expect(await runConfiguredReportAutomation()).toEqual(NOTHING);
      await s.approve({}, { recipients: [] });
      expect(await runConfiguredReportAutomation()).toMatchObject({ principals: 1, accepted: 0 });
      expect(provider.calls).toEqual([]);
      await w.setRole("Manager");
      expect(await runConfiguredReportAutomation()).toEqual({ ...NOTHING, errors: 1 });
      vi.stubEnv("ENABLE_SCHEDULERS", "false");
      expect(await runConfiguredReportAutomation()).toEqual(NOTHING);
    });
  });
});
