/** Real canonical memberships plus private approval file; no provider calls. */
import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { makeReportWorkerGrant } from "../server/services/reportBuilder/report-grant/reportGrant";
import { createHmdReportHistoryBinding } from "../server/services/hmdConnector/reportHistoryBinding";
import { createHmdCurrentStateSourceBindings } from "../server/services/hmdConnector/reportSourceBindings";
import { createPhase11Reporting } from "../../hmd-system-connector/src/reports/index.mjs";

const flags = [
  "REPORT_BUILDER_ENABLED",
  "REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED",
  "REPORT_BUILDER_STORAGE_ROOT",
  "REPORT_BUILDER_SCHEDULER_ENABLED",
  "REPORT_BUILDER_DELIVERY_ENABLED",
  "ENABLE_SCHEDULERS",
] as const;
describe("configured automation with current database authorization", () => {
  it("requires exact current approval and membership and immediately respects revocation", async () => {
    const saved = Object.fromEntries(flags.map((key) => [key, process.env[key]]));
    const root = await mkdtemp(join(tmpdir(), "report-automation-grant-"));
    await chmod(root, 0o700);
    await writeFile(join(root, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
    try {
      await withFactoryWorld(async (world) => {
        await world.setRole("Developer");
        Object.assign(process.env, {
          REPORT_BUILDER_ENABLED: "true",
          REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED: "true",
          REPORT_BUILDER_STORAGE_ROOT: root,
          REPORT_BUILDER_SCHEDULER_ENABLED: "true",
          REPORT_BUILDER_DELIVERY_ENABLED: "true",
          ENABLE_SCHEDULERS: "true",
        });
        const templateId = randomUUID(),
          versionId = randomUUID(),
          scheduleId = randomUUID(),
          recipientId = randomUUID();
        await world.q(
          "INSERT INTO report_templates (company_id,id,name,created_by) VALUES ($1,$2,'Synthetic automation',$3)",
          [world.companyId, templateId, world.userId]
        );
        await world.q(
          "INSERT INTO report_template_versions (company_id,id,template_id,version_no,state,definition,created_by,published_at) VALUES ($1,$2,$3,1,'published','{}',$4,now())",
          [world.companyId, versionId, templateId, world.userId]
        );
        await world.q(
          "INSERT INTO report_schedules (company_id,id,template_id,version_id,name,timezone,recurrence,principal_user_id,created_by) VALUES ($1,$2,$3,$4,'Synthetic','UTC','{}',$5,$5)",
          [world.companyId, scheduleId, templateId, versionId, world.userId]
        );
        const [stockItem] = await world.q<{ id: number }>(
          "INSERT INTO stock_items (company_id, code, name, uom, active, reorder_level) VALUES ($1, $2, 'Synthetic canonical item', 'PCS', true, 7) RETURNING id",
          [world.companyId, `HMD-${randomUUID().slice(0, 8)}`]
        );
        const [recipient] = await world.q<{ updated_at: Date }>(
          "INSERT INTO report_recipients (company_id,id,name,chat_id,kind,enabled,created_by) VALUES ($1,$2,'Synthetic','123456789@c.us','individual',true,$3) RETURNING updated_at",
          [world.companyId, recipientId, world.userId]
        );
        const policy = {
          version: 1,
          owners: [
            {
              companyId: world.companyId,
              sender: { settingsId: 2, instanceId: "1234567890" },
              maintenance: false,
              grants: [
                {
                  principalUserId: world.userId,
                  templateId,
                  versionId,
                  sourceCompanyIds: [],
                  expiresAt: new Date(Date.now() + 86400000).toISOString(),
                  recipients: [
                    {
                      recipientId,
                      chatId: "123456789@c.us",
                      approvedRevision: new Date(recipient.updated_at).toISOString(),
                    },
                  ],
                },
              ],
            },
          ],
        };
        const writePolicy = (value: unknown) =>
          writeFile(join(root, ".report-builder-automation.json"), JSON.stringify(value), { mode: 0o600 });
        await writePolicy(policy);
        await runWithDatabaseScopeRuntimeContext(
          createTenantDatabaseScope(world.companyId, [], "authorized-companies"),
          async () => {
            const grant = await makeReportWorkerGrant(world.userId, world.companyId);
            expect(await grant.canExecuteSchedule!(world.companyId, templateId, scheduleId)).toBe(true);
            const sourceBindings = createHmdCurrentStateSourceBindings({
              erpCommit: "e82a2aa88b69db311f8878f76053e9295c320be7",
              principalUserId: world.userId,
              sources: ["stock-item-master"],
            });
            const reportLayer = createPhase11Reporting({
              environment: "isolated",
              productionEnabled: false,
              erpCommit: "e82a2aa88b69db311f8878f76053e9295c320be7",
              bindings: [
                createHmdReportHistoryBinding({
                  erpCommit: "e82a2aa88b69db311f8878f76053e9295c320be7",
                  principalUserId: world.userId,
                }),
                ...sourceBindings,
              ],
            });
            const operation = reportLayer.tools[0].operation;
            const report = await operation.execute({}, {}, {
              operationId: operation.id,
              version: operation.version,
              resource: "reports.builder",
              action: "export",
              risk: "read",
              companyId: world.companyId,
              input: { limit: 10, offset: 0, format: "json", filters: {} },
            });
            expect(report.companyId).toBe(world.companyId);
            expect(report.sourceRevision).toBe("e82a2aa88b69db311f8878f76053e9295c320be7");
            expect(report.provenance).toEqual([
              { service: "report-builder-history", version: "e82a2aa88b69db311f8878f76053e9295c320be7" },
            ]);
            const sourceOperation = reportLayer.tools[1].operation;
            const rawSourceReport = await sourceBindings[0].run({}, {}, {
              companyId: world.companyId,
              input: { limit: 10, offset: 0, filters: { recordIds: [Number(stockItem.id)] } },
            });
            expect(rawSourceReport.rows).toHaveLength(1);
            const sourceReport = await sourceOperation.execute({}, {}, {
              operationId: sourceOperation.id,
              version: sourceOperation.version,
              resource: "inventory.items",
              action: "export",
              risk: "read",
              companyId: world.companyId,
              input: { limit: 10, offset: 0, format: "json", filters: { recordIds: [Number(stockItem.id)] } },
            });
            expect(sourceReport.rows).toEqual([
              {
                recordId: String(Number(stockItem.id)),
                data: {
                  code: expect.stringMatching(/^HMD-/),
                  name: "Synthetic canonical item",
                  unit: "PCS",
                  active: true,
                  reorderLevel: "7.000",
                },
              },
            ]);
            expect(sourceReport.provenance).toEqual([
              { service: "report-source-stock-item-master", version: "e82a2aa88b69db311f8878f76053e9295c320be7" },
            ]);
            expect(await grant.canManage("create", world.companyId)).toBe(false);
            const send = {
              companyId: world.companyId,
              runId: randomUUID(),
              templateId,
              versionId,
              sourceCompanyIds: [],
              recipientId,
              chatId: "123456789@c.us",
            };
            expect(await grant.canDeliverReport(send)).toBe(true);
            expect(await grant.canDeliverReport({ ...send, versionId: randomUUID() })).toBe(false);
            expect(await grant.canDeliverReport({ ...send, sourceCompanyIds: [world.companyId] })).toBe(false);
            await world.q(
              "UPDATE report_recipients SET updated_at=updated_at+interval '1 second' WHERE company_id=$1 AND id=$2",
              [world.companyId, recipientId]
            );
            expect(await grant.canDeliverReport(send)).toBe(false);
            await writePolicy({ version: 1, owners: [] });
            expect(await grant.canExecuteSchedule!(world.companyId, templateId, scheduleId)).toBe(false);
            await writePolicy(policy);
            await world.q(
              "DELETE FROM user_security_permissions WHERE user_id = $1 AND company_id = $2 AND permission = 'reports.builder.use'",
              [world.userId, world.companyId]
            );
            expect(await grant.canExecuteSchedule!(world.companyId, templateId, scheduleId)).toBe(false);
            await world.q(
              "INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by) VALUES ($1, $2, 'reports.builder.use', $1)",
              [world.userId, world.companyId]
            );
            expect(await grant.canExecuteSchedule!(world.companyId, templateId, scheduleId)).toBe(true);
            await world.setRole("Manager");
            expect(await grant.canExecuteSchedule!(world.companyId, templateId, scheduleId)).toBe(false);
            await expect(
              operation.execute({}, {}, {
                operationId: operation.id,
                version: operation.version,
                resource: "reports.builder",
                action: "export",
                risk: "read",
                companyId: world.companyId,
                input: { limit: 10, offset: 0, format: "json", filters: {} },
              })
            ).rejects.toThrow();
            await expect(
              sourceOperation.execute({}, {}, {
                operationId: sourceOperation.id,
                version: sourceOperation.version,
                resource: "inventory.items",
                action: "export",
                risk: "read",
                companyId: world.companyId,
                input: { limit: 10, offset: 0, format: "json", filters: { recordIds: [Number(stockItem.id)] } },
              })
            ).rejects.toThrow();
          }
        );
      });
    } finally {
      for (const key of flags)
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      await rm(root, { recursive: true, force: true });
    }
  });
});
