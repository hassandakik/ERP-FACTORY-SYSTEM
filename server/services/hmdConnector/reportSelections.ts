import { REPORT_ACCOUNT_KINDS, type ReportSourceId, type ReportSourceRequest } from "@shared/reportBuilder/dataSources";
import {
  listReportSourceDescriptors,
  parseReportSource,
  authorizeReportSource,
  executeReportSource,
} from "../reportBuilder/source-engine/sourceEngine";
import type { ReportApiGrant } from "../reportBuilder/report-grant/reportGrant";
import { pinnedDbClient } from "../../lib/pinnedDbClient";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { connectorTransaction } from "./connectorTransaction";
import { jsonColumn } from "./reportSourceBindings";

const id = { type: "integer", minimum: 1, maximum: 2147483647 };
const day = { type: "string", minLength: 10, maxLength: 10 };
const ids = { type: "array", items: id, minItems: 1, maxItems: 100 };
const choice = (values: readonly string[]) => ({ type: "string", minLength: 1, maxLength: 40, enum: values });
const closed = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const range = closed({ recordIds: ids, from: day, asOf: day }, ["asOf"]);
const account = { accountKind: choice(REPORT_ACCOUNT_KINDS), from: day, asOf: day };
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
const inputs = closed(
  { key: text(80), kind: choice(["text", "boolean", "date", "money", "quantity"]), currency: text(3), unit: text(50) },
  ["key", "kind"]
);
const selections = [
  [
    "account-balances",
    "balances",
    "accounting.balances",
    closed({ ...account, recordIds: ids }, ["accountKind", "recordIds", "asOf"]),
  ],
  [
    "account-statement",
    "statement",
    "accounting.statement",
    closed({ ...account, recordIds: { ...ids, maxItems: 1 } }, ["accountKind", "recordIds", "asOf"]),
  ],
  ["posted-voucher-lines", "voucher_lines", "accounting.entries", range],
  ["property-posted-payments", "property_payments", "properties.payments", range],
  ["supplier-partner-offloads", "sp_offloads", "purchasing.supplier_partner", range],
  [
    "intercompany-links",
    "intercompany_links",
    "accounting.intercompany",
    closed({ destinationCompanyId: id, recordIds: ids }),
  ],
  [
    "manual-inputs",
    "manual_inputs",
    "reports.builder",
    closed({
      asOf: day,
      manualInputs: closed({
        templateId: text(36),
        entries: { type: "array", items: inputs, minItems: 1, maxItems: 100 },
      }),
    }),
  ],
  [
    "account-fx-closing",
    "fx_closing",
    "accounting.fx",
    closed({
      asOf: day,
      accounts: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: closed({ accountKind: choice(["ledger", "bank", "customer"]), accountId: id }),
      },
      fxClosing: closed(
        {
          mode: choice(["native", "translated-usd"]),
          currency: text(3),
          maxRateAgeDays: { type: "integer", minimum: 0, maximum: 365 },
        },
        ["mode"]
      ),
    }),
  ],
] as const satisfies readonly (readonly [ReportSourceId, string, string, unknown])[];

type Selection = {
  companyId: number;
  input: {
    offset: number;
    limit: number;
    filters: Record<string, unknown> & {
      destinationCompanyId?: number;
      accounts?: { accountKind: string; accountId: number }[];
    };
  };
};
function requestFor(source: ReportSourceId, { companyId, input }: Selection) {
  if (input.offset !== 0) throw Error("Explicit selection required");
  const { destinationCompanyId, accounts, ...filters } = input.filters;
  const companyIds = destinationCompanyId ? [companyId, destinationCompanyId] : [companyId];
  const accountSelections = accounts?.map((a) => ({ ...a, companyId }));
  return parseReportSource({
    ...filters,
    source,
    companyIds,
    maxRows: input.limit,
    ...(accountSelections ? { accountSelections } : {}),
  });
}
export async function readHeldSource(raw: unknown, grant: Pick<ReportApiGrant, "canRead">) {
  const client = pinnedDbClient();
  if (!client) throw Error("Missing report transaction");
  const request = parseReportSource(raw);
  await authorizeReportSource(request, grant);
  return executeReportSource(connectorTransaction(client), request, undefined, undefined, 1800000);
}
function inScope<T>(request: ReportSourceRequest, work: () => Promise<T>) {
  const [owner, ...others] = request.companyIds;
  return runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(owner, others, others.length ? "authorized-companies" : "active-company"),
    work
  );
}
export function selectedReportBindings(erpCommit: string, grant?: ReportApiGrant) {
  const catalog = listReportSourceDescriptors();
  return selections.map(([source, suffix, resource, querySchema]) => {
    const descriptor = catalog.find((d) => d.id === source);
    if (!descriptor) throw Error("Report source unavailable");
    const columns = descriptor.columns.filter((x) => x.key !== "recordId");
    const rowSchema = closed(
      Object.fromEntries(columns.map((x) => [x.key, jsonColumn(x)])),
      columns.filter((x) => !x.nullable).map((x) => x.key)
    );
    // Each binding instance lives for exactly one host invocation.
    const authorized = new Set<string>();
    return {
      name: "hmd_report_" + suffix,
      resource,
      reviewId: "selection-" + suffix + "-" + erpCommit.slice(0, 12),
      description: "Export authorized " + descriptor.label + " for an explicit selection",
      querySchema,
      rowSchema,
      async run(context: unknown, _actor: unknown, intent: Selection) {
        if (!grant || !pinnedDbClient() || context !== pinnedDbClient()) throw Error("Missing authorized report grant");
        const req = requestFor(source, intent);
        const result = await inScope(req, () => readHeldSource(req, grant));
        const rows = result.rows.map(({ recordId, ...data }) => {
          const key = [data.companyId, data.kind ?? "row", recordId].join(":");
          authorized.add(key);
          return {
            recordId: key,
            data: Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null)),
          };
        });
        return {
          companyId: intent.companyId,
          rows,
          hasMore: false,
          sourceRevision: erpCommit,
          generatedAt: new Date().toISOString(),
          provenance: [{ service: "report-source-" + source, version: erpCommit }],
        };
      },
      async authorizeRow(_context: unknown, _actor: unknown, _intent: unknown, key: string) {
        return authorized.delete(key);
      },
    };
  });
}
