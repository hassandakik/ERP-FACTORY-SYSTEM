import { listReportHistory } from "../reportBuilder/reportHistory";
import { makeReportWorkerGrant } from "../reportBuilder/report-grant/reportGrant";

export const HMD_REPORT_HISTORY_OPERATION = "phase11.report.hmd_report_history";

type ConnectorIntent = {
  companyId: number;
  input: {
    limit: number;
    offset: number;
    filters: { templateId?: string; mode?: "manual" | "scheduled"; state?: string };
  };
};

/** Canonical host binding for the connector. It delegates both data selection
 * and every authorization decision to the existing Report Builder service.
 * It deliberately supports offset zero only because the ERP service owns its
 * opaque cursor; connector pagination must not invent database offsets.
 */
export function createHmdReportHistoryBinding(input: {
  erpCommit: string;
  principalUserId: string;
  apiGrant?: Awaited<ReturnType<typeof makeReportWorkerGrant>>;
}) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit) || !input.principalUserId) throw new Error("Invalid HMD report binding");
  return Object.freeze({
    name: "hmd_report_history",
    description: "Authorized canonical ERP report history",
    resource: "reports.builder",
    reviewId: `erp-report-history-${input.erpCommit.slice(0, 12)}`,
    formats: ["json"] as const,
    querySchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        templateId: { type: "string", minLength: 36, maxLength: 36 },
        mode: { type: "string", minLength: 6, maxLength: 9, enum: ["manual", "scheduled"] },
        state: { type: "string", minLength: 1, maxLength: 40 },
      },
      required: [],
    },
    rowSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        templateId: { type: "string", minLength: 36, maxLength: 36 },
        versionId: { type: "string", minLength: 36, maxLength: 36 },
        mode: { type: "string", minLength: 1, maxLength: 20 },
        state: { type: "string", minLength: 1, maxLength: 40 },
        reportingDate: { type: "string", minLength: 10, maxLength: 10 },
        createdAt: { type: "string", minLength: 20, maxLength: 40 },
      },
      required: ["templateId", "versionId", "mode", "state", "reportingDate", "createdAt"],
    },
    async run(_context: unknown, _actor: unknown, intent: ConnectorIntent) {
      if (intent.input.offset !== 0) throw new Error("Canonical report cursor required");
      const grant = input.apiGrant ?? (await makeReportWorkerGrant(input.principalUserId, intent.companyId));
      const page = await listReportHistory({ limit: intent.input.limit, ...intent.input.filters }, grant);
      return {
        companyId: intent.companyId,
        rows: page.items.map((item) => ({
          recordId: item.id,
          data: {
            templateId: item.templateId,
            versionId: item.versionId,
            mode: item.mode,
            state: item.state,
            reportingDate: item.reportingDate ?? "1970-01-01",
            createdAt: item.createdAt,
          },
        })),
        hasMore: page.next !== null,
        sourceRevision: input.erpCommit,
        generatedAt: new Date().toISOString(),
        provenance: [{ service: "report-builder-history", version: input.erpCommit }],
      };
    },
    async authorizeRow(_context: unknown, _actor: unknown, intent: ConnectorIntent, recordId: string) {
      const grant = input.apiGrant ?? (await makeReportWorkerGrant(input.principalUserId, intent.companyId));
      return grant.canReadRun(intent.companyId, recordId);
    },
  });
}
