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
import { defined } from "@shared/defined";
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
type ReportResult = {
  companyId: number;
  sourceRevision: string;
  provenance: unknown;
  rows: Array<{ recordId: string; data: Record<string, unknown> }>;
};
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
        const supplierId = await world.one(
          "INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Synthetic source supplier', 'source@example.invalid') RETURNING id",
          [world.companyId, `SUP-${randomUUID().slice(0, 8)}`]
        );
        const containerId = await world.one(
          "INSERT INTO containers (company_id, container_number, import_date, supplier_id, status, grand_total) VALUES ($1, $2, '2026-01-01', $3, 'OTW', 12.34) RETURNING id",
          [world.companyId, `HMD-C-${randomUUID().slice(0, 8)}`, supplierId]
        );
        const spContainerId = await world.one(
          "INSERT INTO sp_containers (company_id, container_number, invoice_date, invoice_number, invoice_total_usd, supplier_name) VALUES ($1, $2, '2026-01-02', $3, 23.45, 'Synthetic SP supplier') RETURNING id",
          [world.companyId, `HMD-SP-${randomUUID().slice(0, 8)}`, `INV-${randomUUID().slice(0, 8)}`]
        );
        const factoryContainerId = await world.one(
          "INSERT INTO factory_containers (company_id, container_number, status, origin, destination) VALUES ($1, $2, 'PENDING', 'Synthetic origin', 'Synthetic destination') RETURNING id",
          [world.companyId, `HMD-FC-${randomUUID().slice(0, 8)}`]
        );
        const adjustmentId = await world.one(
          "INSERT INTO git_agent_adjustments (company_id, agent_name, type, amount, description) VALUES ($1, 'Synthetic agent', 'credit', 3.21, 'Synthetic adjustment') RETURNING id",
          [world.companyId]
        );
        const prepaymentId = await world.one(
          "INSERT INTO sp_prepaid_charges (company_id, container_id, charge_type, amount_paid_usd, amount_used_usd, prepaid_date) VALUES ($1, $2, 'duty', 10, 2, '2026-01-03') RETURNING id",
          [world.companyId, spContainerId]
        );
        const ledgerId = await world.one(
          "INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Synthetic source ledger', 'Asset') RETURNING id",
          [world.companyId, `LED-${randomUUID().slice(0, 8)}`]
        );
        const voucherId = await world.one(
          "INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount) VALUES ($1, 'Journal', $2, '2026-01-04', 5) RETURNING id",
          [world.companyId, `HMD-V-${randomUUID().slice(0, 8)}`]
        );
        const debitEntryId = await world.one(
          "INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, $3, 5, 0) RETURNING id",
          [world.companyId, voucherId, ledgerId]
        );
        const creditEntryId = await world.one(
          "INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, $3, 0, 5) RETURNING id",
          [world.companyId, voucherId, ledgerId]
        );
        const dueDateId = await world.one(
          "INSERT INTO transporter_entry_due_dates (company_id, voucher_entry_id, due_date) VALUES ($1, $2, '2026-02-01') RETURNING id",
          [world.companyId, debitEntryId]
        );
        const allocationId = await world.one(
          "INSERT INTO transporter_payment_allocations (company_id, debit_entry_id, credit_entry_id, allocated_amount) VALUES ($1, $2, $3, 5) RETURNING id",
          [world.companyId, debitEntryId, creditEntryId]
        );
        const retailSaleId = await world.one(
          "INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, subtotal, total_amount) VALUES ($1, $2, $3, $4, 9.99, 9.99) RETURNING id",
          [world.companyId, world.locationId, world.userId, `HMD-${randomUUID()}`]
        );
        const propertyUnitId = await world.one(
          "INSERT INTO property_units (company_id, unit_number, unit_type, location_group) VALUES ($1, $2, 'office', 'synthetic') RETURNING id",
          [world.companyId, `UNIT-${randomUUID().slice(0, 8)}`]
        );
        const propertyContractId = await world.one(
          "INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount) VALUES ($1, $2, 'Synthetic tenant', '2026-01-01', 100) RETURNING id",
          [world.companyId, propertyUnitId]
        );
        const baleId = await world.one(
          "INSERT INTO factory_bales (company_id, reference_number, bale_code, category, weight_kg, quantity) VALUES ($1, $2, $3, 'Synthetic', 45.5, 1) RETURNING id",
          [world.companyId, `REF-${randomUUID()}`, `BALE-${randomUUID().slice(0, 8)}`]
        );
        const sourceRecordIds: Record<string, number> = {
          "erp-logistics": containerId,
          "sp-logistics": spContainerId,
          "factory-tracker": factoryContainerId,
          "git-agent-adjustments": adjustmentId,
          "erp-containers": containerId,
          "factory-containers": factoryContainerId,
          "supplier-partner-containers": spContainerId,
          "supplier-partner-prepayments": prepaymentId,
          "transporter-due-dates": dueDateId,
          "transporter-allocations": allocationId,
          "retail-completed-sales": retailSaleId,
          "property-contracts": propertyContractId,
          "stock-item-master": Number(stockItem.id),
          "factory-bale-records": baleId,
        };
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
            expect(
              await defined(grant.canExecuteSchedule, "grant.canExecuteSchedule")(
                world.companyId,
                templateId,
                scheduleId
              )
            ).toBe(true);
            const sourceBindings = createHmdCurrentStateSourceBindings({
              erpCommit: "e82a2aa88b69db311f8878f76053e9295c320be7",
              principalUserId: world.userId,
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
            const reportActor = {
              employeeId: world.userId,
              authEpoch: "synthetic-auth-epoch",
              enrollmentEpoch: "synthetic-enrollment-epoch",
              clientId: "synthetic-report-client",
              familyId: "synthetic-report-family",
              resource: "hmd-system-connector",
            };
            const operation = reportLayer.tools[0].operation;
            const report = (await operation.execute({}, reportActor, {
              operationId: operation.id,
              version: operation.version,
              resource: "reports.builder",
              action: "export",
              risk: "read",
              companyId: world.companyId,
              idempotencyKey: null,
              input: { limit: 10, offset: 0, format: "json", filters: {} },
            })) as ReportResult;
            expect(report.companyId).toBe(world.companyId);
            expect(report.sourceRevision).toBe("e82a2aa88b69db311f8878f76053e9295c320be7");
            expect(report.provenance).toEqual([
              { service: "report-builder-history", version: "e82a2aa88b69db311f8878f76053e9295c320be7" },
            ]);
            const stockBindingIndex = sourceBindings.findIndex((binding) => binding.name === "hmd_report_stock_items");
            const sourceOperation = reportLayer.tools[stockBindingIndex + 1].operation;
            const sourceReport = (await sourceOperation.execute({}, reportActor, {
              operationId: sourceOperation.id,
              version: sourceOperation.version,
              resource: "inventory.items",
              action: "export",
              risk: "read",
              companyId: world.companyId,
              idempotencyKey: null,
              input: { limit: 10, offset: 0, format: "json", filters: { recordIds: [Number(stockItem.id)] } },
            })) as ReportResult;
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
            for (const [index, binding] of sourceBindings.entries()) {
              const source = binding.reviewId.slice("erp-source-".length, -13);
              const operation = reportLayer.tools[index + 1].operation;
              const result = (await operation.execute({}, reportActor, {
                operationId: operation.id,
                version: operation.version,
                resource: binding.resource,
                action: "export",
                risk: "read",
                companyId: world.companyId,
                idempotencyKey: null,
                input: { limit: 10, offset: 0, format: "json", filters: { recordIds: [sourceRecordIds[source]] } },
              })) as ReportResult;
              expect(result.rows, source).toHaveLength(1);
              expect(result.rows[0].recordId, source).toBe(String(sourceRecordIds[source]));
            }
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
            expect(
              await defined(grant.canExecuteSchedule, "grant.canExecuteSchedule")(
                world.companyId,
                templateId,
                scheduleId
              )
            ).toBe(false);
            await writePolicy(policy);
            await world.q(
              "DELETE FROM user_security_permissions WHERE user_id = $1 AND company_id = $2 AND permission = 'reports.builder.use'",
              [world.userId, world.companyId]
            );
            expect(
              await defined(grant.canExecuteSchedule, "grant.canExecuteSchedule")(
                world.companyId,
                templateId,
                scheduleId
              )
            ).toBe(false);
            await world.q(
              "INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by) VALUES ($1, $2, 'reports.builder.use', $1)",
              [world.userId, world.companyId]
            );
            expect(
              await defined(grant.canExecuteSchedule, "grant.canExecuteSchedule")(
                world.companyId,
                templateId,
                scheduleId
              )
            ).toBe(true);
            await world.setRole("Manager");
            expect(
              await defined(grant.canExecuteSchedule, "grant.canExecuteSchedule")(
                world.companyId,
                templateId,
                scheduleId
              )
            ).toBe(false);
            await expect(
              operation.execute({}, reportActor, {
                operationId: operation.id,
                version: operation.version,
                resource: "reports.builder",
                action: "export",
                risk: "read",
                companyId: world.companyId,
                idempotencyKey: null,
                input: { limit: 10, offset: 0, format: "json", filters: {} },
              })
            ).rejects.toThrow();
            await expect(
              sourceOperation.execute({}, reportActor, {
                operationId: sourceOperation.id,
                version: sourceOperation.version,
                resource: "inventory.items",
                action: "export",
                risk: "read",
                companyId: world.companyId,
                idempotencyKey: null,
                input: { limit: 10, offset: 0, format: "json", filters: { recordIds: [Number(stockItem.id)] } },
              })
            ).rejects.toThrow();
            for (const [index, binding] of sourceBindings.entries()) {
              const source = binding.reviewId.slice("erp-source-".length, -13);
              const revokedOperation = reportLayer.tools[index + 1].operation;
              await expect(
                revokedOperation.execute({}, reportActor, {
                  operationId: revokedOperation.id,
                  version: revokedOperation.version,
                  resource: binding.resource,
                  action: "export",
                  risk: "read",
                  companyId: world.companyId,
                  idempotencyKey: null,
                  input: {
                    limit: 10,
                    offset: 0,
                    format: "json",
                    filters: { recordIds: [sourceRecordIds[source]] },
                  },
                })
              ).rejects.toThrow();
            }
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
