import { describe, expect, it } from "vitest";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import { operationalConfigSchema } from "../shared/reportBuilder/operationalConfig";
import { statementConfigSchema } from "../shared/reportBuilder/statementConfig";
import type { TemplateBinding } from "../shared/reportBuilder/templateDefinition";
import { allocateDutyEstimate } from "../server/services/reportBuilder/report-generation/dutyAllocation";
import { prepareOperationalDataset } from "../server/services/reportBuilder/report-generation/operationalDataset";
import { enrichStatementDataset } from "../server/services/reportBuilder/report-generation/statementDataset";
import {
  logisticsRow as container,
  sourceData as data,
  tableSection as table,
  type Cell,
} from "./helpers/reportSectionFixture";

const invalidField = expect.objectContaining({ code: "INVALID_FIELD" });

describe("duty estimate", () => {
  const config = operationalConfigSchema.parse({
    mode: "duties",
    balanceBindingKey: "ledger",
    coverageConfirmed: true,
    agents: [{ companyId: 1, agent: "agent a", accountId: 11, sign: "debit-positive" }],
  });
  if (config.mode !== "duties") throw new Error("fixture");
  const account = { companyId: 1, recordId: 11, kind: "ledger", currency: "USD", openingSideAssumed: false };
  const balance = (closing: Cell, change: Record<string, Cell> = {}) =>
    data("account-balances", [{ ...account, closing, ...change }], { basis: "posted-ledger-usd", asOf: "2026-03-31" });
  const allocate = (rows: ReportSourceRow[], closing: Cell = "130.00", change: Record<string, Cell> = {}) =>
    allocateDutyEstimate(rows, balance(closing, change), config, "2026-03-31");

  it("clears the oldest offloads first, breaking ties by border, creation and record", () => {
    const rows = [
      container(5, { offloadDate: "2026-02-02" }),
      container(4, { borderDate: null }),
      container(3, { createdAt: "2026-01-02" }),
      container(2, { createdAt: null }),
      container(9),
      container(1),
    ];
    const result = allocate(rows, "350.00");
    expect(result.map((r) => [r.recordId, r.allocationStatus, r.estimatedClearedUsd, r.estimatedRemainingUsd])).toEqual(
      [
        [2, "Estimated cleared", "100.00", "0.00"],
        [1, "Estimated cleared", "100.00", "0.00"],
        [9, "Estimated partial", "50.00", "50.00"],
        [3, "Estimated open", "0.00", "100.00"],
        [4, "Estimated open", "0.00", "100.00"],
        [5, "Estimated open", "0.00", "100.00"],
      ]
    );
  });
  it("lists active containers without allocating and skips zero fees and other agents", () => {
    const rows = [
      container(1, { stage: "active", offloadDate: null }),
      container(2, { dutyFee: "0.0000" }),
      container(3, { agent: null }),
      container(4),
    ];
    expect(allocate(rows, "100").map((r) => [r.recordId, r.allocationStatus, r.estimatedClearedUsd])).toEqual([
      [1, "Active estimate", null],
      [4, "Estimated open", "0.00"],
    ]);
  });
  it.each<[string, Record<string, Cell>]>([
    ["an unknown stage", { stage: "unknown" }],
    ["no offload date", { offloadDate: null }],
    ["an impossible offload date", { offloadDate: "2026-02-30" }],
    ["an offload after the report date", { offloadDate: "2026-04-01" }],
    ["a missing fee", { dutyFee: null }],
    ["a sub-cent fee", { dutyFee: "1.001" }],
    ["a negative fee", { dutyFee: "-1" }],
    ["another fee currency", { feeCurrency: "AED" }],
  ])("refuses a container with %s", (_name, change) => {
    expect(() => allocate([container(1, change)], "0")).toThrow(invalidField);
  });
  it("refuses a balance it cannot trust", () => {
    const rows = [container(1), container(2)];
    expect(() => allocate(rows, "10", { currency: "EUR" })).toThrow(invalidField);
    expect(() => allocate(rows, "10", { openingSideAssumed: true })).toThrow(invalidField);
    expect(() => allocate(rows, "10", { recordId: 12 })).toThrow(invalidField);
    expect(() => allocate(rows, 10)).toThrow(invalidField);
    expect(() => allocate(rows, "-10")).toThrow("opposite sign");
    expect(() => allocate(rows, "200.01")).toThrow("exceeds complete");
    const stale = { ...balance("10"), asOf: "2026-03-30" };
    expect(() => allocateDutyEstimate(rows, stale, config, "2026-03-31")).toThrow("scope or date");
  });

  describe("source cohort", () => {
    const binding = (key: string, source: TemplateBinding["source"], change = {}): TemplateBinding => ({
      key,
      source,
      companyIds: [1],
      period: { mode: "current" },
      maxRows: 5000,
      ...change,
    });
    const bindings = new Map([
      ["erp", binding("erp", "erp-logistics")],
      ["sp", binding("sp", "sp-logistics")],
    ]);
    const logistics = (change: object = {}) =>
      table({
        operational: operationalConfigSchema.parse({ mode: "logistics", additionalBindingKeys: ["sp"], ...change }),
      });
    const erp = data("erp-logistics", [
      container(1, { eta: "2026-05-01" }),
      container(2, { eta: null }),
      container(3, { eta: "2026-04-01" }),
    ]);
    const sp = data("sp-logistics", [container(4, { sourceKind: "sp", eta: "", status: "OTW" })], { companyIds: [2] });
    const run = (
      section = logistics(),
      change: Record<string, ReportSourceResult> = {},
      on: string | undefined = "2026-03-31"
    ) =>
      prepareOperationalDataset(
        section,
        bindings,
        new Map(Object.entries({ erp, sp, ...change })),
        on,
        () => undefined
      );

    it("sorts by the chosen field with blanks last and filters by stage", () => {
      expect(run(logistics({ sortBy: "eta" })).rows.map((r) => r.recordId)).toEqual([3, 1, 2, 4]);
      expect(run().rows.map((r) => r.recordId)).toEqual([1, 2, 3, 4]);
      expect(run(logistics({ scope: "active" })).rows.map((r) => r.recordId)).toEqual([4]);
      expect(run().companyIds).toEqual([1, 2]);
    });
    it("refuses overlapping, unidentified and mismatched sources", () => {
      const bad =
        (rows: ReportSourceRow[], change: Partial<ReportSourceResult> = {}) =>
        () =>
          run(logistics(), { sp: data("sp-logistics", rows, change) });
      expect(bad([container(9, { sourceKind: "sp", containerNumber: null })])).toThrow("identity missing");
      expect(bad([container(9, { sourceKind: "sp", containerNumber: " c 1 " })])).toThrow("Duplicate physical");
      expect(bad([container(9)])).toThrow("Unexpected operational source");
      expect(bad([], { asOf: "2026-01-01" })).toThrow("current logistics data");
      expect(bad([], { columns: [] })).toThrow("Incompatible");
      expect(() => run(logistics(), { sp: erp })).toThrow("Duplicate operational source company");
      expect(() => run(table())).toThrow(invalidField);
      expect(() => run(logistics(), {}, "")).toThrow(invalidField);
      expect(() => run(logistics(), {}, "2026-02-30")).toThrow("Invalid operational reporting date");
      const many = Array.from({ length: 5001 }, (_, i) => container(i + 1));
      expect(() => run(logistics({ additionalBindingKeys: [] }), { erp: data("erp-logistics", many) })).toThrow(
        expect.objectContaining({ code: "LAYOUT_LIMIT" })
      );
    });
    it("requires both owner cohorts and a matching ledger for duties", () => {
      const duties = table({ operational: { ...config, additionalBindingKeys: ["sp"] } });
      const same = { sp: { ...sp, companyIds: [1] }, ledger: balance("300") };
      expect(run(duties, same).rows).toHaveLength(4);
      expect(() => run(duties, { ledger: balance("300") })).toThrow("ERP and SP owner cohorts");
      expect(() => run(table({ operational: config }), same)).toThrow("ERP and SP owner cohorts");
      expect(() => run(duties, { sp: same.sp })).toThrow("Duty ledger companies");
      const filtered = new Map([...bindings, ["erp", binding("erp", "erp-logistics", { recordIds: [1] })]] as const);
      expect(() =>
        prepareOperationalDataset(
          duties,
          filtered,
          new Map(Object.entries({ erp, ...same })),
          "2026-03-31",
          () => undefined
        )
      ).toThrow("full unfiltered");
    });
  });
});

describe("statement enrichment", () => {
  const entry = (entryId: number | null, rowKind = "posted"): ReportSourceRow => ({
    companyId: 1,
    recordId: entryId ?? 0,
    entryId,
    rowKind,
  });
  const base = data("account-statement", [entry(1), entry(2), entry(null, "opening")]);
  const offloaded = { companyId: 1, recordId: 7, containerNumber: "C7", numberPlate: null, offloadDate: "2026-01-30" };
  const config = (change: object = {}) =>
    statementConfigSchema.parse({
      containerBindingKey: "c",
      paymentTermsDays: 30,
      mappings: [{ entryId: 1, containerId: 7, classification: "transport-charge" }],
      ...change,
    });
  const run = (change: object = {}, containers: ReportSourceRow[] = [offloaded], due: ReportSourceRow[] = []) =>
    enrichStatementDataset(
      base,
      config(change),
      new Map([
        ["c", data("erp-containers", containers)],
        ["d", data("transporter-due-dates", due)],
      ])
    ).rows;
  it("derives the due date from the terms unless a stored date exists", () => {
    expect(run()[0]).toMatchObject({
      containerNumber: "C7",
      dueDate: "2026-03-01",
      dueDateBasis: "reviewed-terms-from-offload",
    });
    expect(run()[1]).toMatchObject({ classification: "unclassified", dueDate: null, dueDateBasis: null });
    expect(run()[2]).toMatchObject({ classification: null, mappingBasis: null });
    const due = [
      { companyId: 1, recordId: 1, voucherEntryId: 1, dueDate: "2026-02-02" },
      { companyId: 1, recordId: 2, voucherEntryId: null, dueDate: "bad" },
      { companyId: 1, recordId: 3, voucherEntryId: 99, dueDate: "bad" },
    ];
    expect(run({ dueDateBindingKey: "d" }, [offloaded], due)[0]).toMatchObject({
      dueDate: "2026-02-02",
      dueDateBasis: "stored-override-at-capture",
    });
  });
  it("refuses bad dates, repeated containers and the wrong base", () => {
    for (const offloadDate of ["2026-02-30", "30/01/2026", 5])
      expect(() => run({}, [{ ...offloaded, offloadDate }])).toThrow(invalidField);
    expect(() => run({}, [offloaded, offloaded])).toThrow("Duplicate statement mapping");
    expect(() => run({}, [])).toThrow("Mapped container unavailable");
    expect(() => run({ requireClassification: true })).toThrow("reviewed classification");
    expect(() => enrichStatementDataset(data("account-balances", []), config(), new Map())).toThrow("one canonical");
    expect(() => enrichStatementDataset({ ...base, companyIds: [1, 2] }, config(), new Map())).toThrow("one canonical");
    expect(enrichStatementDataset(base, statementConfigSchema.parse({}), new Map()).rows).toHaveLength(3);
  });
});
