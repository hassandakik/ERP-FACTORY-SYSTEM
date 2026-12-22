import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { userCompanyRoles } from "@shared/schema";
import type { ReportPrivateStore } from "../reportBuilder/automation-grant/generatedArtifact";
import { generateReport } from "../reportBuilder/report-generation/reportGeneration";
import { downloadGeneratedReport } from "../reportBuilder/report-run-read/reportRunRead";
import { loadRunTemplate } from "../reportBuilder/automation-grant/runAccess";
import { readReportSource } from "../reportBuilder/source-engine/sourceEngine";
import { makeReportApiGrant, type ReportApiGrant } from "../reportBuilder/report-grant/reportGrant";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../security/companyRequestRuntimeContext";
import type { ReportBinding, ReportDownload } from "hmd-system-connector/reports";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type ConnectorActor = { employeeId: string };
type ConnectorIntent = {
  companyId: number;
  input: {
    limit: number;
    offset: number;
    format: "xlsx";
    filters: {
      scope: "ledger_account_period";
      accountId: number;
      from: string;
      asOf: string;
      currency: "USD";
    };
  };
};

export interface HmdAccountPeriodReportConfig {
  erpCommit: string;
  ownerCompanyId: number;
  accountId: number;
  from: string;
  asOf: string;
  templateId: string;
  versionId: string;
  definitionSha256: string;
  privateStore: ReportPrivateStore;
}

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function assertConfig(input: HmdAccountPeriodReportConfig): void {
  if (
    !/^[a-f0-9]{40}$/.test(input.erpCommit) ||
    !Number.isSafeInteger(input.ownerCompanyId) ||
    input.ownerCompanyId <= 0 ||
    !Number.isSafeInteger(input.accountId) ||
    input.accountId <= 0 ||
    !validDate(input.from) ||
    !validDate(input.asOf) ||
    input.from > input.asOf ||
    invalidReportTemplateConfig(input)
  )
    throw new Error("Invalid HMD account-period report binding");
}

function assertRequest(config: HmdAccountPeriodReportConfig, actor: unknown, intent: ConnectorIntent) {
  const filters = intent?.input?.filters;
  if (
    !actor ||
    typeof (actor as ConnectorActor).employeeId !== "string" ||
    !(actor as ConnectorActor).employeeId ||
    intent.companyId !== config.ownerCompanyId ||
    intent.input.limit !== 1 ||
    intent.input.offset !== 0 ||
    intent.input.format !== "xlsx" ||
    invalidReportFilters(config, filters)
  )
    throw new Error("HMD account-period report scope denied");
  return actor as ConnectorActor;
}

function sourceRequest(config: HmdAccountPeriodReportConfig) {
  return {
    source: "account-balances" as const,
    companyIds: [config.ownerCompanyId],
    accountKind: "ledger" as const,
    recordIds: [config.accountId],
    from: config.from,
    asOf: config.asOf,
    maxRows: 1,
  };
}

function assertTemplate(config: HmdAccountPeriodReportConfig, loaded: Awaited<ReturnType<typeof loadRunTemplate>>) {
  const [binding] = loaded.definition.bindings;
  if (
    loaded.definitionSha256 !== config.definitionSha256 ||
    loaded.definition.bindings.length !== 1 ||
    binding.source !== "account-balances" ||
    binding.companyIds.length !== 1 ||
    binding.companyIds[0] !== config.ownerCompanyId ||
    binding.accountKind !== "ledger" ||
    binding.recordIds?.length !== 1 ||
    binding.recordIds[0] !== config.accountId ||
    invalidReportPeriod(config, binding, loaded)
  )
    throw new Error("HMD account-period template changed");
}

export async function withCurrentGrant<T>(
  config: Pick<HmdAccountPeriodReportConfig, "ownerCompanyId">,
  actor: ConnectorActor,
  work: (grant: ReportApiGrant) => Promise<T>
): Promise<T> {
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(config.ownerCompanyId), async () => {
    const memberships = await db
      .select({ role: userCompanyRoles.role })
      .from(userCompanyRoles)
      .where(and(eq(userCompanyRoles.userId, actor.employeeId), eq(userCompanyRoles.companyId, config.ownerCompanyId)))
      .limit(2);
    if (memberships.length !== 1) throw new Error("HMD account-period membership denied");
    return runWithCompanyRequestRuntimeContext(
      {
        userId: actor.employeeId,
        companyId: config.ownerCompanyId,
        role: memberships[0].role,
        method: "POST",
        path: "/hmd/connector/reports/account-period",
        developerBypass: false,
      },
      async () => work(await makeReportApiGrant(actor.employeeId, config.ownerCompanyId))
    );
  });
}

function cents(value: unknown): string {
  const amount = new Decimal(String(value));
  if (!amount.isFinite() || amount.decimalPlaces() > 6 || amount.abs().greaterThan("99999999999999.99"))
    throw new Error("Invalid HMD account-period amount");
  return amount.toFixed(2);
}

export function createHmdAccountPeriodReportBinding(input: HmdAccountPeriodReportConfig): ReportBinding<unknown> {
  assertConfig(input);
  const command = reportCommand(input);
  return Object.freeze({
    name: "hmd_report_account_period",
    ...reportMetadata(input),
    async run(_context: unknown, actorValue: unknown, intent: ConnectorIntent) {
      const actor = assertRequest(input, actorValue, intent);
      return withCurrentGrant(input, actor, async (grant) => {
        const loaded = await loadRunTemplate(command, grant);
        assertTemplate(input, loaded);
        const source = await readReportSource(sourceRequest(input), grant);
        if (source.rows.length !== 1) throw new Error("HMD account-period result unavailable");
        const row = source.rows[0];
        const generated = await generateReport(command, grant, input.privateStore);
        if (generated.state !== "validated" || !generated.artifactSha256 || generated.issues.length)
          throw new Error("HMD account-period export unavailable");
        const file = await downloadGeneratedReport({ runId: generated.runId }, grant, input.privateStore);
        if (file.sha256 !== generated.artifactSha256 || file.cacheControl !== "private, no-store")
          throw new Error("HMD account-period artifact changed");
        return {
          companyId: input.ownerCompanyId,
          rows: [
            {
              recordId: `ledger:${input.accountId}`,
              data: {
                accountId: input.accountId,
                currency: "USD",
                opening: cents(row.opening),
                periodDebit: cents(row.periodDebit),
                periodCredit: cents(row.periodCredit),
                closing: cents(row.closing),
              },
            },
          ],
          hasMore: false,
          sourceRevision: input.erpCommit,
          generatedAt: new Date().toISOString(),
          provenance: [{ service: "report-builder-account-period", version: input.erpCommit }],
          artifact: {
            runId: generated.runId,
            sha256: file.sha256,
            filename: file.filename,
            sizeBytes: file.bytes.length,
          },
        };
      });
    },
    async authorizeRow(_context: unknown, actorValue: unknown, intent: ConnectorIntent, recordId: string) {
      const actor = assertRequest(input, actorValue, intent);
      if (recordId !== `ledger:${input.accountId}`) return false;
      return withCurrentGrant(input, actor, async (grant) => {
        const source = await readReportSource(sourceRequest(input), grant);
        return source.rows.length === 1 && source.rows[0].recordId === input.accountId;
      });
    },
    async download(_context: unknown, actorValue: unknown, intent: ConnectorIntent, runId: string) {
      const actor = assertRequest(input, actorValue, intent);
      return withCurrentGrant(input, actor, async (grant) => {
        const file = await downloadGeneratedReport({ runId }, grant, input.privateStore);
        if (file.contentType !== XLSX || file.cacheControl !== "private, no-store")
          throw new Error("HMD account-period download unavailable");
        return {
          bytes: file.bytes,
          sha256: file.sha256,
          filename: file.filename,
          mediaType: XLSX,
          cacheControl: file.cacheControl as "private, no-store",
        } satisfies ReportDownload;
      });
    },
  });
}

function invalidReportTemplateConfig(input: HmdAccountPeriodReportConfig) {
  return (
    !UUID.test(input.templateId) ||
    !UUID.test(input.versionId) ||
    !/^[a-f0-9]{64}$/.test(input.definitionSha256) ||
    !input.privateStore ||
    typeof input.privateStore.get !== "function" ||
    typeof input.privateStore.putNew !== "function"
  );
}

function invalidReportFilters(config: HmdAccountPeriodReportConfig, filters: ConnectorIntent["input"]["filters"]) {
  return (
    filters?.scope !== "ledger_account_period" ||
    filters.accountId !== config.accountId ||
    filters.from !== config.from ||
    filters.asOf !== config.asOf ||
    filters.currency !== "USD"
  );
}

function invalidReportPeriod(
  config: HmdAccountPeriodReportConfig,
  binding: Awaited<ReturnType<typeof loadRunTemplate>>["definition"]["bindings"][number],
  loaded: Awaited<ReturnType<typeof loadRunTemplate>>
) {
  return (
    binding.period.mode !== "fixed" ||
    binding.period.from !== config.from ||
    binding.period.asOf !== config.asOf ||
    binding.maxRows !== 1 ||
    !loaded.definition.worksheets.some((sheet) =>
      sheet.sections.some((section) => section.kind === "table" && section.bindingKey === binding.key)
    )
  );
}

function reportCommand(input: HmdAccountPeriodReportConfig) {
  const command = {
    templateId: input.templateId,
    versionId: input.versionId,
    reportingDate: input.asOf,
    timezone: "UTC",
    mode: "manual" as const,
  };
  return command;
}

function reportMetadata(input: HmdAccountPeriodReportConfig) {
  return {
    description: "Canonical ERP USD ledger-account period report with private XLSX export",
    resource: "accounting.period_report",
    reviewId: `erp-account-period-${input.erpCommit.slice(0, 12)}`,
    formats: ["xlsx"] as const,
    querySchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        scope: { type: "string", minLength: 21, maxLength: 21, enum: ["ledger_account_period"] },
        accountId: { type: "integer", minimum: 1, maximum: 2147483647 },
        from: { type: "string", minLength: 10, maxLength: 10 },
        asOf: { type: "string", minLength: 10, maxLength: 10 },
        currency: { type: "string", minLength: 3, maxLength: 3, enum: ["USD"] },
      },
      required: ["scope", "accountId", "from", "asOf", "currency"],
    },
    rowSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        accountId: { type: "integer", minimum: 1, maximum: 2147483647 },
        currency: { type: "string", minLength: 3, maxLength: 3, enum: ["USD"] },
        opening: { type: "string", minLength: 1, maxLength: 40 },
        periodDebit: { type: "string", minLength: 1, maxLength: 40 },
        periodCredit: { type: "string", minLength: 1, maxLength: 40 },
        closing: { type: "string", minLength: 1, maxLength: 40 },
      },
      required: ["accountId", "currency", "opening", "periodDebit", "periodCredit", "closing"],
    },
  } as const;
}
