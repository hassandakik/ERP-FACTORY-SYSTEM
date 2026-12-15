import { describe, expect, it } from "vitest";
import { operationalConfigSchema } from "../shared/reportBuilder/operationalConfig";
import {
  templateDefinitionSchema,
  compileTemplateSnapshot,
  type TemplateDefinition,
  type TemplateTable,
} from "../shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import { deriveLogisticsRow } from "../server/services/reportBuilder/report-generation/operationalDerivations";
import { allocateDutyEstimate } from "../server/services/reportBuilder/report-generation/dutyAllocation";
import { prepareOperationalDataset } from "../server/services/reportBuilder/report-generation/operationalDataset";
import { prepareLayoutTable } from "../server/services/reportBuilder/report-generation/layoutTable";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import { RECORD_SOURCE_BY_ID } from "../server/services/reportBuilder/source-engine/sourceCatalog";
import { defined } from "@shared/defined";

const day = "2026-11-24";
const logistics = operationalConfigSchema.parse({ mode: "logistics", additionalBindingKeys: ["sp"] });
const duties = operationalConfigSchema.parse({
  mode: "duties",
  additionalBindingKeys: ["sp"],
  balanceBindingKey: "ledger",
  coverageConfirmed: true,
  agents: [{ companyId: 1, agent: "Synthetic Agent", accountId: 11, sign: "credit-positive" }],
});
if (duties.mode !== "duties") throw Error("fixture");
function row(recordId: number, patch: Record<string, string | number | boolean | null> = {}): ReportSourceRow {
  return {
    companyId: 1,
    recordId,
    sourceKind: "erp",
    containerNumber: "TEST" + recordId,
    status: "Offloaded",
    offloadDate: "2026-11-01",
    borderDate: "2026-11-01",
    eta: "2026-11-01",
    createdAt: "2026-10-01 00:00:00",
    transporter: "FARHAT",
    numberPlate: null,
    documentsReceived: true,
    documentsSentDate: null,
    agent: "Synthetic Agent",
    feeCurrency: "USD",
    dutyFee: "100.00",
    transportFee: "20.00",
    storedAmount: "200.00",
    amountBasis: "erp-stored-grand-total",
    companyName: "Synthetic Company",
    supplierName: null,
    shopName: null,
    location: null,
    billOfLadingStatus: null,
    freightStatus: null,
    trackingLink: null,
    trackingCheckedAt: null,
    trackingStatus: null,
    carrier: null,
    ...patch,
  };
}
const spRow = row(1, {
  sourceKind: "sp",
  containerNumber: "TEST-SP1",
  offloadDate: "2026-11-02",
  amountBasis: "sp-invoice-total-usd",
});
function dataset(source: "erp-logistics" | "sp-logistics", rows: ReportSourceRow[]): ReportSourceResult {
  return {
    source,
    companyIds: [1],
    columns: defined(RECORD_SOURCE_BY_ID.get(source), "RECORD_SOURCE_BY_ID.get(source)").descriptor.columns,
    rows,
    emptyCompanyIds: rows.length ? [] : [1],
    basis: "current-state",
    from: null,
    asOf: null,
    consistency: "single-read-transaction",
  };
}
function balance(closing = "-150.00"): ReportSourceResult {
  return {
    source: "account-balances",
    companyIds: [1],
    columns: [
      { key: "companyId", type: "integer", nullable: false },
      { key: "recordId", type: "integer", nullable: false },
      { key: "kind", type: "text", nullable: false },
      { key: "currency", type: "text", nullable: false },
      { key: "openingSideAssumed", type: "boolean", nullable: false },
      { key: "closing", type: "decimal", nullable: false },
    ],
    rows: [{ companyId: 1, recordId: 11, kind: "ledger", currency: "USD", openingSideAssumed: false, closing }],
    emptyCompanyIds: [],
    basis: "posted-ledger-usd",
    from: null,
    asOf: day,
    consistency: "single-read-transaction",
  };
}
function definition(mode: "logistics" | "duties" = "logistics") {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [
      { key: "erp", source: "erp-logistics", companyIds: [1], period: { mode: "current" } },
      { key: "sp", source: "sp-logistics", companyIds: [1], period: { mode: "current" } },
      ...(mode === "duties"
        ? [
            {
              key: "ledger",
              source: "account-balances",
              companyIds: [1],
              accountKind: "ledger",
              recordIds: [11],
              period: { mode: "report-date" },
            },
          ]
        : []),
    ],
    worksheets: [
      {
        key: "git",
        name: "Synthetic GIT",
        sections: [
          {
            key: "list",
            kind: "table",
            anchor: { row: 1, column: 1 },
            bindingKey: "erp",
            operational: mode === "duties" ? duties : logistics,
            columns: (mode === "duties"
              ? ["containerNumber", "allocationBasis", "estimatedRemainingUsd"]
              : ["containerNumber", "maxOffloadDate", "daysDelayed"]
            ).map((field) => ({ field, header: field })),
          },
        ],
      },
    ],
  });
}
function sources(erp = [row(1), row(2, { status: "OTW", offloadDate: null })], sp = [spRow]) {
  return new Map<string, ReportSourceResult>([
    ["erp", dataset("erp-logistics", erp)],
    ["sp", dataset("sp-logistics", sp)],
    ["ledger", balance()],
  ]);
}
function prepare(def = definition(), data = sources()) {
  return prepareOperationalDataset(
    def.worksheets[0].sections[0] as TemplateTable,
    new Map(def.bindings.map((b) => [b.key, b])),
    data,
    day,
    () => undefined
  );
}
function snapshot(def: TemplateDefinition, data = sources()): ReportSnapshot {
  const request = defined(compileTemplateSnapshot(def, day, "Asia/Beirut"), "request");
  const datasets = request.datasets.map(({ key }) => ({ key, data: defined(data.get(key), "data.get(key)") }));
  const proofs = datasets.map(({ key, data }, i) =>
    describeDataset(key, sha256(JSON.stringify(normalizeSourceRequest(request.datasets[i].request))), data)
  );
  const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
    version: 1,
    capturedAt: "2026-11-24T10:00:00.000Z",
    reportingDate: day,
    timezone: "Asia/Beirut",
    companyIds: [1],
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: proofs.reduce((s, p) => s + p.rowCount, 0),
    bytes: proofs.reduce((s, p) => s + p.bytes, 0),
    uniqueReads: proofs.length,
    datasets: proofs,
  };
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets };
}
describe("operational components", () => {
  it("uses explicit report date and canonical 11/14 day SLA windows", () => {
    for (const [transporter, deadline] of [
      ["FARHAT", "2026-11-12"],
      ["continental", "2026-11-12"],
      ["TRH", "2026-11-15"],
      ["Other", "2026-11-15"],
    ]) {
      expect(deriveLogisticsRow(row(1, { status: "OTW", transporter }), logistics, day)).toMatchObject({
        maxOffloadDate: deadline,
        daysDelayed: 23,
        isOverdue: true,
        docsReadyNotSent: true,
      });
    }
  });
  it("suppresses delay after truck assignment and overdue after completion", () => {
    expect(deriveLogisticsRow(row(1, { status: "OTW", numberPlate: "TEST" }), logistics, day).daysDelayed).toBeNull();
    expect(deriveLogisticsRow(row(1), logistics, day)).toMatchObject({
      stage: "completed",
      daysDelayed: null,
      isOverdue: false,
    });
  });
  it("uses UTC calendar arithmetic across year and DST boundaries with overrides", () => {
    const cfg = operationalConfigSchema.parse({
      mode: "logistics",
      deadlineOverrides: [{ transporter: "TRH", days: 3 }],
    });
    expect(
      deriveLogisticsRow(
        row(1, { status: "OTW", transporter: "TRH", borderDate: "2026-12-30", eta: "2026-12-31" }),
        cfg,
        "2027-01-02"
      )
    ).toMatchObject({
      maxOffloadDate: "2027-01-02",
      daysDelayed: 2,
      isOverdue: false,
      etaYear: 2026,
      etaMonth: 12,
      etaInReportingYear: false,
    });
  });
  it("keeps missing dates and unrecognized statuses distinct", () => {
    expect(
      deriveLogisticsRow(row(1, { status: "Unexpected", eta: null, borderDate: null }), logistics, day)
    ).toMatchObject({ stage: "unknown", daysDelayed: null, maxOffloadDate: null, isOverdue: false });
  });
  it("combines ERP and SP without conflating numeric record IDs", () => {
    const data = prepare();
    expect(data.rows.map((r) => [r.sourceKind, r.recordId])).toEqual([
      ["erp", 1],
      ["erp", 2],
      ["sp", 1],
    ]);
    expect(data.rows[2].amountBasis).toBe("sp-invoice-total-usd");
  });
  it("rejects duplicate physical numbers across source systems", () => {
    expect(() => prepare(definition(), sources([row(1)], [{ ...spRow, containerNumber: "test 1" }]))).toThrow();
  });
  it("applies current-date active selection before table rendering", () => {
    const def = definition();
    const section = def.worksheets[0].sections[0] as TemplateTable;
    if (section.operational?.mode !== "logistics") throw Error("fixture");
    section.operational.scope = "active";
    const plan = planReportWorksheets(def, snapshot(def));
    expect(plan.sheets[0].sections[0].rowCount).toBe(1);
    expect(plan.sheets[0].cells.find((c) => c.row === 2 && c.column === 3)?.value).toBe(23);
  });
  it("allocates exact FIFO estimates across both source systems and retains active preview", () => {
    const data = prepare(definition("duties"));
    const completed = data.rows.filter((r) => r.stage === "completed");
    expect(completed.map((r) => [r.sourceKind, r.estimatedClearedUsd, r.estimatedRemainingUsd])).toEqual([
      ["erp", "50.00", "50.00"],
      ["sp", "0.00", "100.00"],
    ]);
    expect(data.rows.find((r) => r.stage === "active")).toMatchObject({
      estimatedClearedUsd: null,
      estimatedRemainingUsd: null,
      allocationBasis: "logistics-estimate-not-payment",
    });
  });
  it("fails if the whole ERP and SP cohort or mapped ledger is unavailable", () => {
    const data = sources();
    data.delete("sp");
    expect(() => prepare(definition("duties"), data)).toThrow();
    const missing = sources();
    missing.delete("ledger");
    expect(() => prepare(definition("duties"), missing)).toThrow();
  });
  it("blocks outstanding amounts above duty estimates, wrong sign and missing evidence", () => {
    const rows = [deriveLogisticsRow(row(1), duties, day)];
    for (const b of [balance("-101"), balance("10"), { ...balance(), asOf: "2026-11-23" }]) {
      expect(() => allocateDutyEstimate(rows, b, duties, day)).toThrow();
    }
    expect(() => allocateDutyEstimate([{ ...rows[0], dutyFee: null }], balance("0"), duties, day)).toThrow();
  });
  it("accepts exact-cent duty fees whatever their stored scale, without rounding", () => {
    const base = deriveLogisticsRow(row(1), duties, day);
    const outcome = (fee: string) =>
      allocateDutyEstimate([{ ...base, dutyFee: fee }], balance("0"), duties, day).map((r) => [
        r.estimatedClearedUsd,
        r.estimatedRemainingUsd,
      ]);
    expect(outcome("100.0000")).toEqual(outcome("100.00"));
    expect(outcome("100.1200")).toEqual(outcome("100.12"));
    expect(outcome("0.0000")).toEqual(outcome("0.00"));
  });
  it("keeps mixed ERP and SP FIFO totals identical when SP fees arrive at scale four", () => {
    const expected = [
      ["erp", "50.00", "50.00"],
      ["sp", "0.00", "100.00"],
    ];
    const completed = (data: ReturnType<typeof sources>) =>
      prepare(definition("duties"), data)
        .rows.filter((r) => r.stage === "completed")
        .map((r) => [r.sourceKind, r.estimatedClearedUsd, r.estimatedRemainingUsd]);
    expect(completed(sources())).toEqual(expected);
    const scaleFour = sources(undefined, [{ ...spRow, dutyFee: "100.0000" }]);
    expect(completed(scaleFour)).toEqual(expected);
  });
  it("fails closed on sub-cent, negative, malformed, oversized and missing duty fees", () => {
    const base = deriveLogisticsRow(row(1), duties, day);
    const allocate = (fee: string | null) =>
      allocateDutyEstimate([{ ...base, dutyFee: fee }], balance("0"), duties, day);
    for (const fee of ["100.0001", "0.0010", "100.0050"]) {
      expect(() => allocate(fee), fee).toThrow("whole number of cents");
    }
    expect(() => allocate("-100.00")).toThrow("Unsupported duty fee currency or sign");
    for (const fee of ["", "abc", "1e2", "100.", ".50", "100,00", " 100.00", "1".repeat(61)]) {
      expect(() => allocate(fee), JSON.stringify(fee)).toThrow("Missing or invalid duty amount");
    }
    expect(() => allocate(null)).toThrow("missing duty fee evidence");
  });
  it("prevents duty allocation based on a selected subset of containers", () => {
    const def = definition("duties");
    def.bindings[0].recordIds = [1];
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
    expect(() => prepare(def)).toThrow();
  });
  it("requires visible stored amount basis and explicit fee currency for sums", () => {
    const def = definition();
    const section = def.worksheets[0].sections[0] as TemplateTable;
    const data = prepare();
    expect(() =>
      prepareLayoutTable(
        {
          ...section,
          columns: [
            { field: "containerNumber", header: "Container" },
            { field: "storedAmount", header: "Amount" },
          ],
        },
        data
      )
    ).toThrow();
    expect(() =>
      prepareLayoutTable(
        {
          ...section,
          columns: [
            { field: "containerNumber", header: "Container" },
            { field: "dutyFee", header: "Duty" },
          ],
          totals: [{ operation: "sum", targetField: "dutyFee", unit: { kind: "quantity", label: "amount" } }],
        },
        data
      )
    ).toThrow();
    expect(
      prepareLayoutTable(
        {
          ...section,
          columns: [
            { field: "containerNumber", header: "Container" },
            { field: "dutyFee", header: "Duty" },
          ],
          totals: [
            {
              operation: "sum",
              targetField: "dutyFee",
              unit: { kind: "currency", code: "USD", currencyField: "feeCurrency" },
            },
          ],
        },
        data
      ).totals.get("dutyFee")
    ).toBe("300");
  });
});
