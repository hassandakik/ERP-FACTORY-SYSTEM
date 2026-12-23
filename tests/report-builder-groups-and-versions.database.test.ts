/** Report Builder account groups, workbook import and version history through the API. */
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ledger } from "./helpers/dispatchFlowFixture";
import { reportPilot, reportVolume } from "./helpers/reportBuilderPilot";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const STALE = "2020-01-01T00:00:00.000Z";
let volume: Awaited<ReturnType<typeof reportVolume>>;
beforeAll(async () => {
  volume = await reportVolume();
});
afterAll(() => volume.remove());
beforeEach(() => volume.enable());
afterEach(() => vi.unstubAllEnvs());
const names = (rows: { name: string }[]) => rows.map((row) => row.name).sort();

describe("report account groups", () => {
  it("creates, changes, pages and archives a group of accounts and notices tampering", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const account = (accountId: number) => ({ companyId: w.companyId, accountKind: "ledger", accountId });
      const cash = account(await ledger(w, `${w.tag}CASH`, "Asset"));
      const bank = account(await ledger(w, `${w.tag}BANK`, "Asset"));
      const created = await api.ok("groups/create", { name: "Money", members: [cash, bank] });
      const groupId: string = created.group.id;
      expect((await api.ok("groups/read", { groupId })).members).toEqual([cash, bank]);
      const unknown = { ...cash, accountId: 2147483000 };
      expect((await api.call("groups/create", { name: "Ghost", members: [unknown] })).status).toBeGreaterThanOrEqual(
        400
      );
      const change = { groupId, expectedUpdatedAt: created.group.updatedAt, name: "Cash only", members: [cash] };
      expect(await api.refused("groups/update", { ...change, expectedUpdatedAt: STALE })).toBe("409 CONFLICT");
      expect(await api.refused("groups/update", { ...change, groupId: randomUUID() })).toBe("404 NOT_FOUND");
      const updated = await api.ok("groups/update", change);
      expect(updated.group.name).toBe("Cash only");
      expect((await api.ok("groups/read", { groupId })).members).toEqual([cash]);

      await api.ok("groups/create", { name: "Bank", members: [bank] });
      const first = await api.ok("groups/list", { limit: 1 });
      const second = await api.ok("groups/list", { limit: 1, after: first.next });
      expect(names([...first.items, ...second.items])).toEqual(["Bank", "Cash only"]);
      expect(second.next).toBeNull();
      const archive = { groupId, expectedUpdatedAt: updated.group.updatedAt, archived: true };
      await api.ok("groups/archive", archive);
      expect(names((await api.ok("groups/list", {})).items)).toEqual(["Bank"]);
      expect(names((await api.ok("groups/list", { archived: true })).items)).toEqual(["Cash only"]);

      await w.q("UPDATE report_account_group_members SET account_id=$1 WHERE group_id=$2", [bank.accountId, groupId]);
      expect(await api.refused("groups/read", { groupId })).toBe("403 FORBIDDEN");
    });
  });
});

describe("report template versions", () => {
  it("imports a workbook as a private draft that must be reviewed first", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const workbook = new ExcelJS.Workbook();
      workbook.addWorksheet("Summary").getCell("A1").value = "Synthetic title";
      const res = await w.agent
        .post("/api/report-builder/templates/import?name=Imported&retentionDays=30")
        .set("Content-Type", "application/octet-stream")
        .send(Buffer.from(await workbook.xlsx.writeBuffer()));
      expect(res.status, res.text).toBe(200);
      const { template, version } = res.body;
      expect(template).toMatchObject({ name: "Imported", retentionDays: 30 });
      expect(res.body.inspection.worksheets).toHaveLength(1);
      const read = await api.ok("templates/read", { templateId: template.id, versionId: version.id });
      expect(read.definition).toMatchObject({ origin: "imported", importReview: "pending" });
      const artifact = await w.q(
        "SELECT kind, filename, storage_key, created_by FROM report_artifacts WHERE company_id=$1",
        [w.companyId]
      );
      expect(artifact).toEqual([
        {
          kind: "template",
          filename: "template-layout.xlsx",
          storage_key: `reports/${w.companyId}/templates/${read.sourceArtifactId}.xlsx`,
          created_by: w.userId,
        },
      ]);
      const run = { templateId: template.id, versionId: version.id, reportingDate: "2026-11-24", timezone: "UTC" };
      const preview = await api.ok("runs/generate", { ...run, mode: "preview" });
      expect(preview.previewReady).toBe(false);
      expect(preview.issues.map((issue: { code: string }) => issue.code)).toContain("IMPORT_REVIEW_REQUIRED");
      const save = {
        templateId: template.id,
        expectedLatestVersionId: version.id,
        definition: read.definition,
        sourceArtifactId: randomUUID(),
      };
      expect(await api.refused("templates/save", save)).toBe("409 NOT_READY");
      expect(await api.refused("templates/save", { ...save, sourceArtifactId: null })).toBe("400 INVALID_REQUEST");
      expect(await api.ok("templates/save", { ...save, sourceArtifactId: read.sourceArtifactId })).toBeTruthy();
    });
  });

  it("pages the version history, restores an old version and lists past runs", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const api = reportPilot(w);
      const report = await api.publish("Published");
      const { templateId, versionId } = report;
      const restored = await api.ok("templates/restore", {
        templateId,
        sourceVersionId: versionId,
        expectedLatestVersionId: versionId,
      });
      expect(restored).toMatchObject({ versionNo: 2, state: "draft" });
      const newest = await api.ok("templates/versions", { templateId, limit: 1 });
      expect(newest.items).toMatchObject([{ versionNo: 2 }]);
      const older = await api.ok("templates/versions", { templateId, limit: 1, beforeVersion: newest.next });
      expect(older).toMatchObject({ items: [{ versionNo: 1, state: "published" }], next: null });
      expect(await api.refused("templates/versions", { templateId: randomUUID() })).toBe("404 NOT_FOUND");

      await api.ok("runs/generate", { ...report, reportingDate: "2026-11-24", timezone: "UTC", mode: "manual" });
      const modes = async (input: Record<string, unknown>) =>
        (await api.ok("history/list", input)).items.map((item: { mode: string }) => item.mode).sort();
      expect(await modes({ templateId })).toEqual(["manual", "preview"]);
      expect(await modes({ templateId, mode: "manual", state: "validated" })).toEqual(["manual"]);
      const page = await api.ok("history/list", { templateId, limit: 1 });
      const rest = await api.ok("history/list", { templateId, limit: 1, after: page.next });
      expect([page.items[0].mode, rest.items[0].mode].sort()).toEqual(["manual", "preview"]);
      expect(rest.next).toBeNull();
      await w.q(
        "UPDATE report_runs SET snapshot_metadata=snapshot_metadata || $2 WHERE company_id=$1 AND mode='manual'",
        [w.companyId, JSON.stringify({ definitionSha256: "0".repeat(64) })]
      );
      expect(await modes({ templateId })).toEqual(["preview"]);
    });
  });
});
