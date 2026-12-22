import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import type { QueryResultRow } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { blankTemplateDefinition, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { sha256 } from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import { createPrivateReportStore } from "../server/services/reportBuilder/automation-grant/privateReportStore";
import { reportUseGranted } from "../server/services/reportBuilder/report-grant/reportGrant";
import { createHmdAccountPeriodReportBinding } from "../server/services/hmdConnector/accountPeriodReportBinding";
import { createPhase11Reporting } from "hmd-system-connector/reports";
import { createIsolatedFileVault } from "hmd-system-connector/mcp/isolated-files";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent } from "hmd-system-connector/security";
import { digestFileBytes } from "hmd-system-connector/mcp/node-wire";

const ERP_REVIEW = "e82a2aa88b69db311f8878f76053e9295c320be7";
const savedFlags = new Map<string, string | undefined>();
const roots: string[] = [];

afterEach(async () => {
  for (const [key, value] of savedFlags) value === undefined ? delete process.env[key] : (process.env[key] = value);
  savedFlags.clear();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function enableReports() {
  for (const key of ["REPORT_BUILDER_ENABLED", "REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED"]) {
    savedFlags.set(key, process.env[key]);
    process.env[key] = "true";
  }
}

async function privateStore() {
  const root = await mkdtemp(join(tmpdir(), "hmd-financial-report-"));
  roots.push(root);
  await chmod(root, 0o700);
  await writeFile(join(root, ".report-builder-volume"), "report-builder-private-v1\n", { mode: 0o600 });
  return createPrivateReportStore({ root, encryptionKey: randomBytes(32) });
}

async function seedWorld() {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname))
    throw new Error("HMD financial report test requires an isolated localhost database");
  const tag = `HMDR${process.pid}${Date.now().toString(36)}`.toUpperCase().slice(0, 18);
  const company = await pool.query<{ id: number }>(
    "INSERT INTO companies (code,name,company_type,base_currency) VALUES ($1::varchar,$1::text,'erp','USD') RETURNING id",
    [tag]
  );
  const user = await pool.query<{ id: string }>(
    "INSERT INTO users (username,password,active) VALUES ($1,'synthetic-only',true) RETURNING id",
    [`hmd-report-${randomUUID()}`]
  );
  const companyId = Number(company.rows[0].id),
    userId = user.rows[0].id;
  await pool.query("INSERT INTO user_company_roles (user_id,company_id,role) VALUES ($1,$2,'Developer')", [
    userId,
    companyId,
  ]);
  await pool.query(
    "INSERT INTO user_security_permissions (user_id,company_id,permission,granted_by) VALUES ($1,$2,'reports.builder.use',$1)",
    [userId, companyId]
  );
  const q = async <T extends QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    (await pool.query<T>(text, params)).rows;
  const one = async (text: string, params: unknown[] = []) => Number((await q<{ id: number }>(text, params))[0].id);
  return { companyId, userId, q, one };
}

describe("HMD canonical account-period report on migrated PostgreSQL", () => {
  it("returns reconciled USD results and the exact private ERP XLSX, then fails closed after revocation", async () => {
    enableReports();
    const world = await seedWorld();
    const accountId = await world.one(
      "INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Synthetic period cash', 'Asset') RETURNING id",
      [world.companyId, `HMD-RPT-${randomUUID().slice(0, 8)}`]
    );
    const counterpartyId = await world.one(
      "INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Synthetic period counterparty', 'Revenue') RETURNING id",
      [world.companyId, `HMD-CTR-${randomUUID().slice(0, 8)}`]
    );
    for (const [date, debit, credit] of [
      ["2026-01-15", "100.25", "0"],
      ["2026-02-10", "40.10", "0"],
      ["2026-02-20", "0", "15.05"],
    ] as const) {
      const voucherId = await world.one(
        "INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount) VALUES ($1, 'Journal', $2, $3, $4) RETURNING id",
        [world.companyId, `HMD-RPT-${randomUUID()}`, date, debit === "0" ? credit : debit]
      );
      await world.q(
        "INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount, narration) VALUES ($1,$2,$3,$4,$5,'synthetic report fixture'),($1,$2,$6,$5,$4,'synthetic report fixture')",
        [world.companyId, voucherId, accountId, debit, credit, counterpartyId]
      );
    }
    const from = "2026-02-01",
      asOf = "2026-02-28",
      templateId = randomUUID(),
      versionId = randomUUID();
    const definition = templateDefinitionSchema.parse({
      ...blankTemplateDefinition(),
      bindings: [
        {
          key: "account_period",
          source: "account-balances",
          companyIds: [world.companyId],
          accountKind: "ledger",
          recordIds: [accountId],
          period: { mode: "fixed", from, asOf },
          maxRows: 1,
        },
      ],
      worksheets: [
        {
          key: "account_period",
          name: "Account Period",
          sections: [
            { kind: "label", key: "title", anchor: { row: 1, column: 1 }, text: "Synthetic USD Account Period" },
            {
              kind: "table",
              key: "balances",
              anchor: { row: 3, column: 1 },
              bindingKey: "account_period",
              columns: [
                { field: "recordId", header: "Account ID" },
                { field: "currency", header: "Currency" },
                { field: "opening", header: "Opening" },
                { field: "periodDebit", header: "Period Debit" },
                { field: "periodCredit", header: "Period Credit" },
                { field: "closing", header: "Closing" },
              ],
              allowEmpty: false,
            },
          ],
        },
      ],
    });
    await world.q(
      "INSERT INTO report_templates (company_id,id,name,created_by,retention_days) VALUES ($1,$2,'Synthetic account period',$3,30)",
      [world.companyId, templateId, world.userId]
    );
    await world.q(
      "INSERT INTO report_template_versions (company_id,id,template_id,version_no,state,definition,created_by,published_at) VALUES ($1,$2,$3,1,'published',$4,$5,now())",
      [world.companyId, versionId, templateId, JSON.stringify(definition), world.userId]
    );
    const store = await privateStore();
    const binding = createHmdAccountPeriodReportBinding({
      erpCommit: ERP_REVIEW,
      ownerCompanyId: world.companyId,
      accountId,
      from,
      asOf,
      templateId,
      versionId,
      definitionSha256: sha256(JSON.stringify(definition)),
      privateStore: store,
    });
    const crypto = createNodeSecurityCrypto();
    const vault = createIsolatedFileVault({
      clock: { now: () => Date.now() },
      crypto,
      digestBytes: digestFileBytes,
      authorize: (actor, companyId) => reportUseGranted(actor.employeeId, companyId),
    });
    const layer = createPhase11Reporting({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_REVIEW,
      bindings: [binding],
      vault,
    });
    const actor = {
      employeeId: world.userId,
      authEpoch: "report-auth-1",
      enrollmentEpoch: "report-enrollment-1",
      clientId: "hmd-report-client",
      familyId: "hmd-report-family",
      resource: "https://hmd-test.invalid/mcp",
    };
    const operation = layer.tools[0].operation;
    const request = {
      operationId: operation.id,
      version: operation.version,
      resource: "accounting.period_report",
      action: "export",
      risk: "read",
      companyId: world.companyId,
      idempotencyKey: null,
      input: {
        limit: 1,
        offset: 0,
        format: "xlsx",
        filters: { scope: "ledger_account_period", accountId, from, asOf, currency: "USD" },
      },
    } satisfies Intent;
    const result = (await operation.execute({}, actor, request)) as {
      rows: unknown[];
      artifact: { file: { fileId: string }; sha256: string };
    };
    expect(result.rows).toEqual([
      {
        recordId: `ledger:${accountId}`,
        data: {
          accountId,
          currency: "USD",
          opening: "100.25",
          periodDebit: "40.10",
          periodCredit: "15.05",
          closing: "125.30",
        },
      },
    ]);
    const independent = await world.q<{ opening: string; debit: string; credit: string; closing: string }>(
      `SELECT '100.25'::numeric::text opening,
          COALESCE(sum(ve.debit_amount),0)::text debit,
          COALESCE(sum(ve.credit_amount),0)::text credit,
          ('100.25'::numeric + COALESCE(sum(ve.debit_amount),0) - COALESCE(sum(ve.credit_amount),0))::text closing
         FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id AND v.company_id=ve.company_id
         WHERE ve.company_id=$1 AND ve.ledger_account_id=$2 AND v.voucher_date BETWEEN $3 AND $4`,
      [world.companyId, accountId, from, asOf]
    );
    expect(independent[0]).toEqual({ opening: "100.25", debit: "40.10", credit: "15.05", closing: "125.30" });
    const exported = await vault.get(actor, world.companyId, result.artifact.file.fileId);
    expect(createHash("sha256").update(exported.bytes).digest("hex")).toBe(result.artifact.sha256);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(new Uint8Array(exported.bytes).buffer);
    const values = workbook.worksheets[0]
      .getSheetValues()
      .flat()
      .filter((value) => value !== undefined && value !== null);
    expect(values).toEqual(expect.arrayContaining([accountId, "USD", 100.25, 40.1, 15.05, 125.3]));
    await expect(operation.execute({}, actor, { ...request, companyId: world.companyId + 1 })).rejects.toThrow();
    await world.q(
      "DELETE FROM user_security_permissions WHERE user_id=$1 AND company_id=$2 AND permission='reports.builder.use'",
      [world.userId, world.companyId]
    );
    await expect(operation.execute({}, actor, request)).rejects.toThrow();
    await expect(vault.get(actor, world.companyId, result.artifact.file.fileId)).rejects.toThrow();
  });
});
