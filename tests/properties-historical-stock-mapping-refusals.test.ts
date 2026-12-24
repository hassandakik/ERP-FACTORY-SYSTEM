import { describe, expect, it } from "vitest";
import {
  groupHistoricalStockConflicts,
  historicalStockAssignments,
  type HistoricalStockAssignment,
  type HistoricalStockOverride,
} from "../server/services/intercompany/payment-core/historicalOtwStockMapping";
import { planHistoricalSourcePoNumbers } from "../server/services/intercompany/payment-core/historicalSourcePoNumbers";

const ERP = 11;
const PROPERTIES = 10;
const item = (id: number, companyId: number, code: string, name = "Blanket", change: object = {}) => ({
  id,
  companyId,
  code,
  name,
  uom: "BALE",
  active: true,
  deletedAt: null,
  ...change,
});
const line = (id: number, stockItemId: number, itemName = "Old label") => ({
  line: { id, poId: 30, stockItemId, itemName },
});
interface Input {
  catalog?: ReturnType<typeof item>[];
  aliases?: { companyId: number; stockItemId: number; aliasCode: string }[];
  lines?: ReturnType<typeof line>[];
  override?: HistoricalStockOverride;
  preserve?: boolean;
}
const assign = ({ catalog, aliases = [], lines = [line(1, 5)], override, preserve = false }: Input = {}) =>
  historicalStockAssignments(
    { stockCatalog: catalog ?? [item(5, ERP, "0012")], stockAliases: aliases, lines },
    30,
    ERP,
    PROPERTIES,
    new Map(override ? [[5, override]] : []),
    preserve
  );

describe("mapping old stock to Properties", () => {
  it("reuses the article with the same code or alias and proposes a new one otherwise", () => {
    const [own, target] = [item(5, ERP, "0012"), item(7, PROPERTIES, "0012", " blanket ")];
    expect(assign({ catalog: [own, target] })[0]).toMatchObject({
      propertiesStockItemId: 7,
      code: "0012",
      name: " blanket ",
      historicalNameDiffers: true,
    });
    const aliased = {
      catalog: [own, item(8, PROPERTIES, "E-1")],
      aliases: [{ companyId: PROPERTIES, stockItemId: 8, aliasCode: "0012" }],
    };
    expect(assign(aliased)[0]).toMatchObject({ propertiesStockItemId: 8, code: "E-1" });
    const rows = assign({ lines: [line(9, 5, "Blanket"), line(2, 5)] });
    expect(rows.map((r) => [r.originalPoLineId, r.propertiesStockItemId, r.historicalNameDiffers])).toEqual([
      [2, null, true],
      [9, null, false],
    ]);
  });
  it.each<[string, Input, string]>([
    ["an order without lines", { lines: [] }, "lines missing or too numerous"],
    ["an unknown article", { lines: [line(1, 99)] }, "needs review: 1"],
    ["an article of another company", { catalog: [item(5, 12, "0012")] }, "needs review"],
    ["an inactive article", { catalog: [item(5, ERP, "0012", "Blanket", { active: false })] }, "needs review"],
    ["an article without a code", { catalog: [item(5, ERP, " ")] }, "needs review"],
    ["a line without a name", { lines: [line(1, 5, " ")] }, "needs review"],
    [
      "an alias pointing outside Properties",
      { aliases: [{ companyId: PROPERTIES, stockItemId: 5, aliasCode: "0012" }] },
      "Invalid Properties stock alias",
    ],
    [
      "two articles for one code",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "0012"), item(8, PROPERTIES, " 0012")] },
      "Ambiguous Properties stock identity",
    ],
    [
      "a target with another name",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "0012", "Pillow")] },
      "Conflicting Properties stock identity",
    ],
    [
      "a target with another unit",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "0012", "Blanket", { uom: "KG" })] },
      "Conflicting Properties stock identity",
    ],
    [
      "a deleted target",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "0012", "Blanket", { deletedAt: new Date(0) })] },
      "Conflicting Properties stock identity",
    ],
    [
      "two old articles for one target",
      {
        catalog: [item(5, ERP, "0012"), item(6, ERP, "0013"), item(7, PROPERTIES, "0012")],
        aliases: [{ companyId: PROPERTIES, stockItemId: 7, aliasCode: "0013" }],
        lines: [line(1, 5), line(2, 6)],
      },
      "Multiple ERP articles map to one",
    ],
    [
      "two old articles with one code",
      { catalog: [item(5, ERP, "0012"), item(6, ERP, "0012 ")], lines: [line(1, 5), line(2, 6)] },
      "Ambiguous ERP stock code",
    ],
    [
      "the same name under another code",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "9")] },
      "requires explicit code mapping: 0012",
    ],
  ])("refuses %s", (_name, input, message) => {
    expect(() => assign(input)).toThrow(message);
  });

  const evidence = "Owner list, page 4";
  const existing = (targetStockItemId: number, text = evidence): HistoricalStockOverride => ({
    sourceStockItemId: 5,
    action: "existing",
    targetStockItemId,
    evidence: text,
  });
  const create = (change: object = {}): HistoricalStockOverride => ({
    sourceStockItemId: 5,
    action: "create",
    code: "0012",
    name: " New blanket ",
    evidence,
    ...change,
  });
  it("follows a reviewed decision and records its evidence", () => {
    const catalog = [item(5, ERP, "0012"), item(7, PROPERTIES, "77", "Throw")];
    expect(assign({ catalog, override: existing(7) })[0]).toMatchObject({
      propertiesStockItemId: 7,
      code: "77",
      name: "Throw",
      reviewedMappingEvidence: evidence,
    });
    expect(assign({ catalog, override: create() })[0]).toMatchObject({
      propertiesStockItemId: null,
      code: "0012",
      name: "New blanket",
      uom: "BALE",
    });
  });
  it.each<[string, Input, string]>([
    ["short evidence", { override: existing(7, "ok") }, "documentary evidence"],
    ["a target of another company", { override: existing(5) }, "wrong owner, status or unit"],
    ["an unknown target", { override: existing(99) }, "wrong owner, status or unit"],
    [
      "a target in another unit",
      { override: existing(7), catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "7", "X", { uom: "KG" })] },
      "wrong owner, status or unit",
    ],
    ["a changed code", { override: create({ code: "0013" }) }, "keep its original stock code"],
    ["an empty name", { override: create({ name: " " }) }, "Invalid reviewed new Properties article"],
    [
      "a name with a control character",
      { override: create({ name: "a\u0007b" }) },
      "Invalid reviewed new Properties article",
    ],
    [
      "a code longer than allowed",
      { catalog: [item(5, ERP, "9".repeat(51))], override: create({ code: "9".repeat(51) }) },
      "Invalid reviewed new Properties article",
    ],
    [
      "a code already in use",
      { catalog: [item(5, ERP, "0012"), item(7, PROPERTIES, "0012")], override: create() },
      "already present in Properties",
    ],
    [
      "a code already used as an alias",
      { override: create(), aliases: [{ companyId: PROPERTIES, stockItemId: 7, aliasCode: "0012" }] },
      "already present in Properties",
    ],
  ])("refuses a reviewed decision with %s", (_name, input, message) => {
    expect(() => assign(input)).toThrow(message);
  });
});

describe("conflicts between mapped articles", () => {
  const mapped = (
    erpStockItemId: number,
    change: Partial<HistoricalStockAssignment> = {}
  ): HistoricalStockAssignment => ({
    ...assign()[0],
    erpStockItemId,
    code: String(erpStockItemId),
    name: `Item ${erpStockItemId}`,
    ...change,
  });
  const group = (code: string, name: string) => ({ ...assignedGroup, code, name });
  const assignedGroup = { id: 1, code: "G", name: "Group" };
  it("holds articles that disagree about one target, group name or category spelling", () => {
    const held = (...rows: HistoricalStockAssignment[]) => groupHistoricalStockConflicts(rows, true);
    expect(held(mapped(1), mapped(2))).toEqual([]);
    expect(held(mapped(1, { propertiesStockItemId: 7 }), mapped(2, { propertiesStockItemId: 7 }))).toEqual([1, 2]);
    expect(held(mapped(1, { category: "Mixed" }), mapped(2, { category: "MIXED" }))).toEqual([1, 2]);
    expect(held(mapped(1, { category: "Mixed" }), mapped(2, { category: "Mixed" }))).toEqual([]);
    expect(held(mapped(1, { group: group("W", "Winter") }), mapped(2, { group: group("w", "Wool") }))).toEqual([1, 2]);
    expect(held(mapped(1, { group: group("W", "Winter") }), mapped(2, { group: group("w", "winter") }))).toEqual([]);
  });
  it("lets a reviewed mapping keep one name under two codes", () => {
    const rows = [mapped(1, { name: "Same" }), mapped(2, { name: "same" })];
    expect(groupHistoricalStockConflicts(rows)).toEqual([1, 2]);
    expect(groupHistoricalStockConflicts(rows.map((r) => ({ ...r, reviewedMappingEvidence: "reviewed" })))).toEqual([]);
  });
});

describe("source order numbers in Properties", () => {
  const order = (id: number, poNumber: string, companyId = ERP) => ({ id, companyId, poNumber });
  const plan = (selected: ReturnType<typeof order>[], existing: string[] = []) => [
    ...planHistoricalSourcePoNumbers({ selected, existingProperties: existing.map((poNumber) => ({ poNumber })) }),
  ];
  it("keeps unique numbers and renames repeated or taken ones without a new collision", () => {
    expect(plan([order(2, "A-2"), order(1, "A-1")])).toEqual([
      [1, "A-1"],
      [2, "A-2"],
    ]);
    expect(plan([order(1, "PO"), order(2, " po ", 12), order(3, "Taken")], ["TAKEN"])).toEqual([
      [1, "HPO-11-1"],
      [2, "HPO-12-2"],
      [3, "HPO-11-3"],
    ]);
    expect(plan([order(1, "X"), order(2, "hpo-11-1")], ["x", "HPO-11-1-1"])).toEqual([
      [1, "HPO-11-1-2"],
      [2, "hpo-11-1"],
    ]);
  });
  it.each([
    [[order(0, "A")]],
    [[order(1.5, "A")]],
    [[order(1, "A", 0)]],
    [[order(1, " ")]],
    [[order(1, "A".repeat(101))]],
    [[order(1, "A"), order(1, "B")]],
  ])("refuses an invalid order identity", (selected) => {
    expect(() => plan(selected)).toThrow("Invalid original PO identity");
  });
});
