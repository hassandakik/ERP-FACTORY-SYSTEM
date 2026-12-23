import {
  REPORT_SOURCE_IDS,
  type ReportSourceColumn,
  type ReportSourceId,
  type ReportSourceRequest,
} from "@shared/reportBuilder/dataSources";
import { makeReportWorkerGrant } from "../reportBuilder/report-grant/reportGrant";
import { listReportSourceDescriptors, readReportSource } from "../reportBuilder/source-engine/sourceEngine";

const CURRENT_STATE_SOURCES = [
  "erp-logistics",
  "sp-logistics",
  "factory-tracker",
  "git-agent-adjustments",
  "erp-containers",
  "factory-containers",
  "supplier-partner-containers",
  "supplier-partner-prepayments",
  "transporter-due-dates",
  "transporter-allocations",
  "retail-completed-sales",
  "property-contracts",
  "stock-item-master",
  "factory-bale-records",
] as const satisfies readonly ReportSourceId[];

const RESOURCE_BY_SOURCE: Readonly<Record<(typeof CURRENT_STATE_SOURCES)[number], string>> = {
  "erp-logistics": "logistics.erp",
  "sp-logistics": "logistics.supplier_partner",
  "factory-tracker": "factory.tracking",
  "git-agent-adjustments": "inventory.agent_adjustments",
  "erp-containers": "inventory.containers",
  "factory-containers": "factory.containers",
  "supplier-partner-containers": "purchasing.supplier_partner",
  "supplier-partner-prepayments": "purchasing.supplier_partner",
  "transporter-due-dates": "logistics.transporters",
  "transporter-allocations": "logistics.transporters",
  "retail-completed-sales": "retail.sales",
  "property-contracts": "properties.contracts",
  "stock-item-master": "inventory.items",
  "factory-bale-records": "factory.bales",
};

const NAME_BY_SOURCE: Readonly<Record<(typeof CURRENT_STATE_SOURCES)[number], string>> = {
  "erp-logistics": "hmd_report_erp_logistics",
  "sp-logistics": "hmd_report_sp_logistics",
  "factory-tracker": "hmd_report_factory_tracker",
  "git-agent-adjustments": "hmd_report_agent_adjustments",
  "erp-containers": "hmd_report_erp_containers",
  "factory-containers": "hmd_report_factory_containers",
  "supplier-partner-containers": "hmd_report_sp_containers",
  "supplier-partner-prepayments": "hmd_report_sp_prepayments",
  "transporter-due-dates": "hmd_report_transporter_due",
  "transporter-allocations": "hmd_report_transporter_alloc",
  "retail-completed-sales": "hmd_report_retail_sales",
  "property-contracts": "hmd_report_property_contracts",
  "stock-item-master": "hmd_report_stock_items",
  "factory-bale-records": "hmd_report_factory_bales",
};

type ConnectorIntent = {
  companyId: number;
  input: { limit: number; offset: number; filters: { recordIds?: number[] } };
};

export function jsonColumn(column: ReportSourceColumn) {
  if (column.type === "integer") return { type: "integer", minimum: -2147483648, maximum: 2147483647 } as const;
  if (column.type === "boolean") return { type: "boolean" } as const;
  return { type: "string", minLength: 0, maxLength: 200000 } as const;
}

function sourceRequest(source: ReportSourceId, intent: ConnectorIntent): ReportSourceRequest {
  return {
    source,
    companyIds: [intent.companyId],
    ...(intent.input.filters.recordIds ? { recordIds: intent.input.filters.recordIds } : {}),
    maxRows: intent.input.limit,
  } as ReportSourceRequest;
}

/**
 * Broad, read-only HMD bindings over the ERP's canonical Report Builder source
 * engine. The engine owns SQL, tenant scoping, a repeatable-read transaction,
 * row limits and source projections. This adapter never accepts SQL, routes or
 * arbitrary fields and deliberately excludes financial/period sources whose
 * request contracts need dedicated tools.
 */
export function createHmdCurrentStateSourceBindings(input: {
  erpCommit: string;
  principalUserId: string;
  apiGrant?: Awaited<ReturnType<typeof makeReportWorkerGrant>>;
  readHeld?: typeof readReportSource;
  sources?: readonly (typeof CURRENT_STATE_SOURCES)[number][];
}) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit) || !input.principalUserId) throw new Error("Invalid HMD source binding");
  const requested = input.sources ?? CURRENT_STATE_SOURCES;
  if (new Set(requested).size !== requested.length || requested.some((source) => !REPORT_SOURCE_IDS.includes(source)))
    throw new Error("Invalid HMD source selection");
  const descriptors = new Map(listReportSourceDescriptors().map((descriptor) => [descriptor.id, descriptor]));
  return requested.map((source) => {
    const descriptor = descriptors.get(source);
    if (!descriptor || descriptor.basis !== "current-state") throw new Error("Unsupported HMD current-state source");
    const dataColumns = descriptor.columns.filter((column) => column.key !== "companyId" && column.key !== "recordId");
    const properties = Object.fromEntries(dataColumns.map((column) => [column.key, jsonColumn(column)]));
    const required = dataColumns.filter((column) => !column.nullable).map((column) => column.key);
    return Object.freeze({
      name: NAME_BY_SOURCE[source],
      description: `Authorized canonical ERP ${descriptor.label}`,
      resource: RESOURCE_BY_SOURCE[source],
      reviewId: `erp-source-${source}-${input.erpCommit.slice(0, 12)}`,
      formats: ["json"] as const,
      querySchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          recordIds: {
            type: "array",
            items: { type: "integer", minimum: 1, maximum: 2147483647 },
            minItems: 1,
            maxItems: 100,
          },
        },
        required: [],
      },
      rowSchema: { type: "object", additionalProperties: false, properties, required },
      async run(_context: unknown, _actor: unknown, intent: ConnectorIntent) {
        if (intent.input.offset !== 0) throw new Error("Canonical source cursor required");
        const grant = input.apiGrant ?? (await makeReportWorkerGrant(input.principalUserId, intent.companyId));
        const result = await (input.readHeld ?? readReportSource)(sourceRequest(source, intent), grant);
        return {
          companyId: intent.companyId,
          rows: result.rows.map((row) => ({
            recordId: String(row.recordId),
            data: Object.fromEntries(
              Object.entries(row).filter(([key, value]) => key !== "companyId" && key !== "recordId" && value !== null)
            ),
          })),
          hasMore: false,
          sourceRevision: input.erpCommit,
          generatedAt: new Date().toISOString(),
          provenance: [{ service: `report-source-${source}`, version: input.erpCommit }],
        };
      },
      async authorizeRow(_context: unknown, _actor: unknown, intent: ConnectorIntent, recordId: string) {
        const id = Number(recordId);
        if (!Number.isSafeInteger(id) || id <= 0) return false;
        const grant = input.apiGrant ?? (await makeReportWorkerGrant(input.principalUserId, intent.companyId));
        return grant.canRead(
          source,
          intent.companyId,
          sourceRequest(source, { ...intent, input: { ...intent.input, filters: { recordIds: [id] } } })
        );
      },
    });
  });
}

export const HMD_CURRENT_STATE_REPORT_SOURCES = CURRENT_STATE_SOURCES;
