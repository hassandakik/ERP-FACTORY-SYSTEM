import { selectedReportBindings, readHeldSource } from "./reportSelections";
import { renderRows } from "./reportFiles";
import { randomUUID } from "node:crypto";
import { createPhase11Reporting, type ReportBinding } from "hmd-system-connector/reports";
import { createIsolatedFileVault } from "hmd-system-connector/mcp/isolated-files";
import { digestFileBytes } from "hmd-system-connector/mcp/node-wire";
import type { McpToolDefinition } from "hmd-system-connector/mcp";
import { canonical, type Actor, type Intent, type SecurityCrypto } from "hmd-system-connector/security";
import {
  createHmdAccountPeriodReportBinding,
  withCurrentGrant,
  type HmdAccountPeriodReportConfig,
} from "./accountPeriodReportBinding";
import { createHmdCurrentStateSourceBindings } from "./reportSourceBindings";
import { createHmdReportHistoryBinding } from "./reportHistoryBinding";
import type { ReportApiGrant } from "../reportBuilder/report-grant/reportGrant";

const erpCommit = "e82a2aa88b69db311f8878f76053e9295c320be7";
const period = "phase11.report.hmd_report_account_period";
type Delivery = { actor: Actor; intent: Intent; expires: number; payload: string; fileId?: string };

function reportStorage(ids: ReadonlySet<string>, crypto: SecurityCrypto, config?: HmdAccountPeriodReportConfig) {
  const pending = new Map<string, Delivery>();
  // Private to this host. Only the committed receipt path below exposes bytes.
  const vault = createIsolatedFileVault({
    clock: { now: Date.now },
    crypto,
    digestBytes: digestFileBytes,
    authorize: (actor, company) => !!actor.employeeId && Number.isSafeInteger(company) && company > 0,
  });
  const financial =
    ids.has(period) && config?.erpCommit === erpCommit
      ? createHmdAccountPeriodReportBinding(Object.freeze({ ...config }))
      : null;
  function bindings(principalUserId: string, apiGrant?: ReportApiGrant) {
    const opts = { principalUserId, erpCommit, apiGrant };
    const bindings: ReportBinding<unknown>[] = [
      createHmdReportHistoryBinding(opts),
      ...createHmdCurrentStateSourceBindings({ ...opts, readHeld: readHeldSource }),
      ...selectedReportBindings(erpCommit, apiGrant),
      ...(financial ? [financial] : []),
    ];
    return createPhase11Reporting({
      environment: "isolated",
      productionEnabled: false,
      erpCommit,
      bindings,
      vault,
      renderRows,
    }).tools;
  }
  function sweep() {
    for (const [key, row] of pending) if (row.expires <= Date.now()) pending.delete(key);
  }
  return { pending, bindings, sweep, vault };
}
function reportTools(
  { pending, bindings, sweep }: ReturnType<typeof reportStorage>,
  ids: ReadonlySet<string>,
  crypto: SecurityCrypto,
  config?: HmdAccountPeriodReportConfig
) {
  const tools: McpToolDefinition<unknown>[] = [];
  if ([...ids].some((id) => id.startsWith("phase11."))) {
    for (const definition of bindings("schema-only")) {
      const d = definition.operation;
      if (!ids.has(d.id)) continue;
      tools.push({
        ...definition,
        description:
          definition.description +
          ". Requires separate approval. Retrieve the export in ERP using the committed receipt.",
        operation: {
          ...d,
          version:
            d.id === period && config
              ? "period-" +
                crypto.sha256(
                  canonical({
                    template: config.templateId,
                    version: config.versionId,
                    definition: config.definitionSha256,
                    owner: config.ownerCompanyId,
                  })
                )
              : d.version,
          risk: "sensitive",
          financial: d.id === period || d.resource.startsWith("accounting.") || d.resource === "properties.payments",
          async execute(ctx, actor, intent) {
            if (intent.risk !== "sensitive" || intent.operationId !== d.id || !intent.idempotencyKey)
              throw Error("Approval required");
            sweep();
            if (pending.size >= 16) throw Error("Export capacity reached");
            const result = await withCurrentGrant({ ownerCompanyId: intent.companyId }, actor, async (grant) => {
              const service = bindings(actor.employeeId, grant).find((t) => t.operation.id === d.id);
              if (!service) throw Error("Missing report binding");
              // Only the internal rendering service sees a read intent. It cannot be registered directly.
              const renderReport = service.operation.execute;
              return renderReport(ctx, actor, { ...intent, risk: "read" });
            });
            const payload = canonical(result, 2100000);
            const fileId = JSON.parse(payload).artifact?.file?.fileId;
            const receiptId = randomUUID();
            if (pending.size >= 16) throw Error("Export capacity reached");
            pending.set(receiptId, { intent, actor, payload, fileId, expires: Date.now() + 900000 });
            return { receiptId };
          },
        },
      });
    }
  }
  return tools;
}
export function isolatedReports(
  ids: ReadonlySet<string>,
  crypto: SecurityCrypto,
  config?: HmdAccountPeriodReportConfig
) {
  const storage = reportStorage(ids, crypto, config);
  const { pending, sweep, vault } = storage;
  const tools = reportTools(storage, ids, crypto, config);
  return {
    tools,
    async retrieve(
      id: string,
      employee: string,
      company: number,
      check: (actor: Actor, intent: Intent) => Promise<boolean>
    ) {
      sweep();
      const row = pending.get(id);
      if (
        !row ||
        row.actor.employeeId !== employee ||
        row.intent.companyId !== company ||
        !(await check(row.actor, row.intent))
      )
        throw Error("Report denied");
      if (row.fileId) return vault.get(row.actor, company, row.fileId);
      return { bytes: Buffer.from(row.payload), ref: { name: "report.json", mediaType: "application/json" } };
    },
    clear: () => pending.clear(),
  };
}
