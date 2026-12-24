/** Report Builder schedules, recipients and manual figures through the API: what may be saved and what is refused. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { labelDefinition, reportPilot, reportVolume } from "./helpers/reportBuilderPilot";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const STALE = "2020-01-01T00:00:00.000Z";
const daily = { frequency: "daily", time: "09:00" };
let volume: Awaited<ReturnType<typeof reportVolume>>;
beforeAll(async () => {
  volume = await reportVolume();
});
afterAll(() => volume.remove());
beforeEach(() => volume.enable());
afterEach(() => vi.unstubAllEnvs());

describe("report schedules", () => {
  it("creates, edits and pages schedules, for published reports only", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const draft = await api.ok("templates/create", { name: "Draft", definition: labelDefinition });
      const plan = { name: "Morning", timezone: "UTC", recurrence: daily };
      expect(
        await api.refused("schedules/create", { ...plan, templateId: draft.template.id, versionId: draft.version.id })
      ).toBe("409 NOT_READY");
      const report = await api.publish("Published");
      const first = await api.ok("schedules/create", { ...plan, ...report });
      expect(first).toMatchObject({
        enabled: false,
        nextRunAt: null,
        principalUserId: w.userId,
        companyId: w.companyId,
      });
      const second = await api.ok("schedules/create", { ...plan, ...report, name: "Evening" });
      const page = await api.ok("schedules/list", { templateId: report.templateId, limit: 1 });
      expect(page.items).toHaveLength(1);
      const rest = await api.ok("schedules/list", { templateId: report.templateId, limit: 1, after: page.next });
      expect([...page.items, ...rest.items].map((row: { id: string }) => row.id).sort()).toEqual(
        [first.id, second.id].sort()
      );
      expect(rest.next).toBeNull();

      const edit = { ...plan, ...report, name: "Weekly", scheduleId: first.id, expectedUpdatedAt: first.updatedAt };
      expect(await api.refused("schedules/update", { ...edit, expectedUpdatedAt: STALE })).toBe("409 CONFLICT");
      expect(await api.refused("schedules/update", { ...edit, scheduleId: randomUUID() })).toBe("404 NOT_FOUND");
      const weekly = { frequency: "weekly", time: "18:30", weekdays: [1, 5] };
      const updated = await api.ok("schedules/update", { ...edit, recurrence: weekly });
      expect(updated).toMatchObject({ name: "Weekly", recurrence: weekly, nextRunAt: null });

      const flag = { scheduleId: first.id, templateId: report.templateId, expectedUpdatedAt: updated.updatedAt };
      expect((await api.ok("schedules/enabled", { ...flag, enabled: false })).updatedAt).toBe(updated.updatedAt);
      expect(await api.refused("schedules/enabled", { ...flag, enabled: true })).toBe("403 FORBIDDEN");
      const audit = await w.q(
        "SELECT action FROM report_audit_events WHERE company_id=$1 AND entity_id=$2 ORDER BY created_at, action",
        [w.companyId, first.id]
      );
      expect(audit).toEqual([{ action: "created" }, { action: "updated" }]);
      const templates = await api.ok("templates/list", {});
      const { updatedAt } = templates.items.find((row: { id: string }) => row.id === report.templateId);
      await api.ok("templates/archive", {
        templateId: report.templateId,
        expectedUpdatedAt: updatedAt,
        archived: true,
      });
      expect(await api.refused("schedules/create", { ...plan, ...report })).toBe("409 ARCHIVED");
    });
  });
});

describe("report recipients", () => {
  it("keeps new recipients off until approved and assigns only approved ones to a schedule", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const report = await api.publish("Published");
      const one = await api.ok("recipients/create", { name: "Owner", kind: "individual", chatId: "96170000001@c.us" });
      const two = await api.ok("recipients/create", {
        name: "Board",
        kind: "group",
        chatId: "120363000000000001@g.us",
      });
      expect(one).toMatchObject({ enabled: false, createdBy: w.userId });
      expect(
        (await api.call("recipients/create", { name: "X", kind: "group", chatId: "96170000001@c.us" })).status
      ).toBe(400);
      const flag = { recipientId: one.id, expectedUpdatedAt: one.updatedAt, enabled: true };
      expect(await api.refused("recipients/enabled", { ...flag, expectedUpdatedAt: STALE })).toBe("409 CONFLICT");
      expect(await api.refused("recipients/enabled", { ...flag, recipientId: randomUUID() })).toBe("404 NOT_FOUND");
      const enabled = await api.ok("recipients/enabled", flag);
      expect(enabled.enabled).toBe(true);
      expect(await api.ok("recipients/enabled", { ...flag, expectedUpdatedAt: enabled.updatedAt })).toEqual(enabled);
      const page = await api.ok("recipients/list", { limit: 1 });
      const rest = await api.ok("recipients/list", { limit: 1, after: page.next });
      expect([...page.items, ...rest.items].map((row: { name: string }) => row.name).sort()).toEqual([
        "Board",
        "Owner",
      ]);
      expect(rest.next).toBeNull();

      const schedule = await api.ok("schedules/create", {
        name: "Daily",
        timezone: "UTC",
        recurrence: daily,
        ...report,
      });
      const ids = { templateId: report.templateId, scheduleId: schedule.id };
      const save = { ...ids, expectedUpdatedAt: schedule.updatedAt, recipientIds: [one.id] };
      expect(await api.refused("recipients/schedule-save", { ...save, recipientIds: [one.id, two.id] })).toBe(
        "409 NOT_READY"
      );
      expect(await api.refused("recipients/schedule-save", { ...save, expectedUpdatedAt: STALE })).toBe("409 CONFLICT");
      const saved = await api.ok("recipients/schedule-save", save);
      expect(saved.recipientIds).toEqual([one.id]);
      expect(await api.ok("recipients/schedule-list", ids)).toEqual([one.id]);
      expect(await api.refused("recipients/schedule-list", { ...ids, scheduleId: randomUUID() })).toBe("404 NOT_FOUND");
      const cleared = { ...save, expectedUpdatedAt: saved.schedule.updatedAt, recipientIds: [] };
      expect((await api.ok("recipients/schedule-save", cleared)).recipientIds).toEqual([]);
      expect(await api.ok("recipients/schedule-list", ids)).toEqual([]);
    });
  });
});

describe("manual report figures", () => {
  it("appends declared figures as numbered revisions and refuses undeclared or stale ones", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const created = await api.ok("templates/create", { name: "Budget", definition: labelDefinition });
      const templateId: string = created.template.id;
      const definition = templateDefinitionSchema.parse({
        ...labelDefinition,
        bindings: [
          {
            key: "inputs",
            source: "manual-inputs",
            companyIds: [w.companyId],
            period: { mode: "report-date" },
            manualInputs: {
              templateId,
              entries: [
                { key: "budget", kind: "money", currency: "USD" },
                { key: "crew", kind: "quantity", unit: "people" },
                { key: "remark", kind: "text" },
              ],
            },
          },
        ],
      });
      await api.ok("templates/save", {
        templateId,
        expectedLatestVersionId: created.version.id,
        sourceArtifactId: null,
        definition,
      });
      const input = {
        templateId,
        key: "budget",
        expectedRevision: 0,
        value: { kind: "money", amount: "1250.50", currency: "USD" },
        effectiveDate: "2026-01-01",
        expiresDate: "2026-12-31",
        reason: "Board decision",
      };
      expect(await api.ok("inputs/append", input)).toMatchObject({
        revision: 1,
        currency: "USD",
        value: { kind: "money", amount: "1250.50" },
        effectiveAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2026-12-31T00:00:00.000Z",
        createdBy: w.userId,
      });
      expect(await api.refused("inputs/append", input)).toBe("409 CONFLICT");
      const next = { ...input, expectedRevision: 1, expiresDate: undefined };
      expect(await api.ok("inputs/append", next)).toMatchObject({ revision: 2, expiresAt: null });
      for (const wrong of [
        { key: "unknown" },
        { value: { kind: "money", amount: "1", currency: "EUR" } },
        { value: { kind: "text", text: "many" } },
        { key: "crew", value: { kind: "quantity", amount: "4", unit: "bales" } },
      ])
        expect(await api.refused("inputs/append", { ...next, expectedRevision: 0, ...wrong })).toBe("409 NOT_READY");
      const crew = { ...input, key: "crew", value: { kind: "quantity", amount: "4", unit: "people" } };
      expect(await api.ok("inputs/append", crew)).toMatchObject({ revision: 1, currency: null });
      expect(await api.refused("inputs/append", { ...input, templateId: randomUUID() })).toBe("404 NOT_FOUND");
    });
  });
});
