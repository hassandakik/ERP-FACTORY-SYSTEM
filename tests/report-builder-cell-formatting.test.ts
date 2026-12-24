import { describe, expect, it } from "vitest";
import {
  worksheetFormattingSchema,
  type FormattingRule,
  type ImportedStyleSample,
} from "../shared/reportBuilder/worksheetFormatting";
import type {
  CellRectangle,
  PlannedCell,
  PlannedWorksheet,
  SectionRange,
  WorksheetPlan,
} from "../shared/reportBuilder/worksheetLayout";
import { formatWorksheet } from "../server/services/reportBuilder/automation-grant/formatWorksheet";
import type { SourceStyleSheet } from "../server/services/reportBuilder/automation-grant/importedStyleSource";
import {
  defaultStyle,
  roleAt,
  safeRuleTypes,
  sampleRow,
  setDimension,
  valueXml,
} from "../server/services/reportBuilder/automation-grant/worksheetFormatPrimitives";
import { conditionalPatch } from "../server/services/reportBuilder/automation-grant/formatRuleEngine";
import { StyleRegistry } from "../server/services/reportBuilder/automation-grant/styleRegistry";
import {
  NS,
  child,
  children,
  parseXml,
  type XmlNode,
} from "../server/services/reportBuilder/automation-grant/importXml";
import { cellValue, renderPlannedWorkbook } from "../server/services/reportBuilder/automation-grant/worksheetRenderer";
import { defined } from "@shared/defined";

const config = expect.objectContaining({ code: "FORMAT_CONFIG" });
const unsafeValue = expect.objectContaining({ code: "UNSAFE_VALUE" });
const row = (n: number, left = 1, right = 2): CellRectangle => ({ top: n, bottom: n, left, right });
const table: SectionRange = {
  key: "table",
  kind: "table",
  originalAnchor: { row: 1, column: 1 },
  bounds: { top: 1, bottom: 4, left: 1, right: 2 },
  header: row(1),
  data: { top: 2, bottom: 3, left: 1, right: 2 },
  empty: null,
  footer: row(4),
  rowCount: 2,
  columns: [
    { field: "name", type: "text", column: 1, data: null },
    { field: "amount", type: "decimal", column: 2, data: null },
  ],
};
const label: SectionRange = {
  ...table,
  key: "title",
  kind: "label",
  bounds: row(1),
  header: null,
  data: null,
  footer: null,
  columns: [],
};
const cell = (r: number, column: number, type: PlannedCell["type"], value: PlannedCell["value"]): PlannedCell => ({
  row: r,
  column,
  type,
  value,
  role: "detail",
});
const rule = (change: Partial<FormattingRule>): FormattingRule => ({
  key: "k",
  sectionKey: "table",
  conditionField: "amount",
  condition: { operator: "gt", value: "0" },
  style: { bold: true },
  ...change,
});
const planned = (
  sections: SectionRange[],
  cells: PlannedCell[],
  formatting: unknown = undefined
): PlannedWorksheet => ({
  key: "s",
  name: "S",
  sections,
  cells,
  merges: [],
  ...(formatting ? { formatting: worksheetFormattingSchema.parse(formatting) } : {}),
});
const collection = (registry: StyleRegistry, name: string) =>
  defined(child(parseXml(Buffer.from(registry.xml())), name), name).children;
const cellsOf = (xml: string) => {
  const root = parseXml(Buffer.from(xml));
  const data = defined(child(root, "sheetData"), "sheetData");
  return children(data, "row").flatMap((r) => children(r, "c"));
};
const styleOf = (xml: string, address: string) =>
  Number(
    defined(
      cellsOf(xml).find((c) => c.attrs.r === address),
      address
    ).attrs.s ?? 0
  );

describe("style registry", () => {
  it("writes borders, alignment and font changes into new styles", () => {
    const registry = new StyleRegistry();
    const id = registry.variant(0, {
      border: { color: "#112233", weight: "medium" },
      horizontal: "right",
      vertical: "top",
      wrapText: false,
      italic: true,
      bold: false,
      fontSize: 14,
    });
    const xf = collection(registry, "cellXfs")[id];
    expect(xf.attrs).toMatchObject({ applyBorder: "1", applyFont: "1", applyAlignment: "1" });
    expect(child(xf, "alignment")?.attrs).toEqual({ horizontal: "right", vertical: "top", wrapText: "0" });
    const border = collection(registry, "borders")[Number(xf.attrs.borderId)];
    expect(border.children.map((side) => [side.name, side.attrs.style])).toEqual([
      ["left", "medium"],
      ["right", "medium"],
      ["top", "medium"],
      ["bottom", "medium"],
      ["diagonal", undefined],
    ]);
    expect(border.children[0].children[0].attrs.rgb).toBe("FF112233");
    const font = collection(registry, "fonts")[Number(xf.attrs.fontId)];
    expect(font.children.map((n) => [n.name, n.attrs.val])).toEqual([
      ["sz", "14"],
      ["name", "Calibri"],
      ["b", "0"],
      ["i", "1"],
    ]);
  });
  it("changes one alignment setting and keeps the others and the protection", () => {
    const xf = `<xf fontId="0"><protection locked="0"/><alignment horizontal="center" vertical="top"/></xf>`;
    const registry = new StyleRegistry(`<styleSheet xmlns="${NS}"><cellXfs>${xf}</cellXfs></styleSheet>`);
    const change = (patch: Parameters<StyleRegistry["variant"]>[1]) => {
      const id = registry.variant(0, patch);
      return collection(registry, "cellXfs")[id].children;
    };
    expect(change({ wrapText: true }).map((n) => [n.name, n.attrs])).toEqual([
      ["alignment", { horizontal: "center", vertical: "top", wrapText: "1" }],
      ["protection", { locked: "0" }],
    ]);
    expect(change({ vertical: "bottom" })[0].attrs).toEqual({ horizontal: "center", vertical: "bottom" });
    expect(change({ horizontal: "left" })[0].attrs).toEqual({ horizontal: "left", vertical: "top" });
  });
  it("shares one custom number format between styles", () => {
    const registry = new StyleRegistry();
    const first = registry.variant(0, { numberFormat: "date" });
    const second = registry.variant(0, { numberFormat: "date", bold: true });
    registry.variant(0, { numberFormat: "decimal3" });
    const percent = registry.variant(0, { numberFormat: "percent2" });
    const xfs = collection(registry, "cellXfs");
    expect(xfs[first].attrs.numFmtId).toBe("164");
    expect(xfs[second].attrs.numFmtId).toBe("164");
    expect(collection(registry, "numFmts").map((n) => n.attrs.formatCode)).toEqual(["dd/mm/yyyy", "#,##0.000"]);
    expect(xfs[percent].attrs.numFmtId).toBe("10");
  });
  it("refuses a style sheet it cannot extend", () => {
    const make = (body: string) => new StyleRegistry(`<styleSheet xmlns="${NS}">${body}</styleSheet>`);
    expect(() => new StyleRegistry(`<styles xmlns="${NS}"/>`)).toThrow(config);
    expect(() => make("")).toThrow(config);
    expect(() => make("<cellXfs/>")).toThrow(config);
    expect(() => make(`<cellXfs>${"<xf/>".repeat(4097)}</cellXfs>`)).toThrow(config);
    const missing = make("<fonts/><borders/><cellXfs><xf/></cellXfs>");
    expect(() => missing.variant(0, { bold: true })).toThrow(config);
    expect(() => missing.variant(0, { border: { color: "#000000", weight: "thin" } })).toThrow(config);
    expect(() => missing.variant(0, { fill: "#FFFFFF" })).toThrow(config);
    for (const base of [-1, 0.5, 1]) expect(() => missing.variant(base, { italic: true })).toThrow(config);
    const full = make(`<cellXfs>${"<xf/>".repeat(4096)}</cellXfs>`);
    expect(() => full.variant(0, { wrapText: true })).toThrow(expect.objectContaining({ code: "FORMAT_LIMIT" }));
  });
});

describe("cell values", () => {
  it.each<[PlannedCell["type"], PlannedCell["value"], unknown]>([
    ["text", "=1+1", "=1+1"],
    ["timestamp", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"],
    ["boolean", false, false],
    ["date", "2024-02-29", new Date("2024-02-29T00:00:00Z")],
    ["integer", 12, 12],
    ["decimal", "-12.50", -12.5],
    ["decimal", null, null],
  ])("keeps a %s value %s", (type, value, expected) => {
    expect(cellValue(cell(1, 1, type, value))).toEqual(expected);
  });
  it.each<[PlannedCell["type"], PlannedCell["value"]]>([
    ["text", 5],
    ["text", "x".repeat(32768)],
    ["text", "a\u0000b"],
    ["boolean", "true"],
    ["date", 5],
    ["date", "29/02/2024"],
    ["date", "1900-02-28"],
    ["date", "2023-02-29"],
    ["date", "2023-13-01"],
    ["integer", "5"],
    ["integer", 1.5],
    ["decimal", true],
    ["decimal", "1e5"],
    ["decimal", "1234567890.1234567"],
  ])("refuses a %s value Excel would change (%s)", (type, value) => {
    expect(() => cellValue(cell(1, 1, type, value))).toThrow(unsafeValue);
  });
  it("writes each type as its own XML form", () => {
    const xml = (type: PlannedCell["type"], value: PlannedCell["value"]) => valueXml(cell(1, 1, type, value));
    expect(valueXml(undefined)).toEqual({ attrs: {}, body: "" });
    expect(xml("boolean", true)).toEqual({ attrs: { t: "b" }, body: "<v>1</v>" });
    expect(xml("boolean", false)).toEqual({ attrs: { t: "b" }, body: "<v>0</v>" });
    expect(xml("date", "1900-03-01").body).toBe("<v>61</v>");
    expect(xml("integer", 7).body).toBe("<v>7</v>");
    expect(xml("text", "_x0041_ <&>\r").body).toBe(
      '<is><t xml:space="preserve">_x005F_x0041_ &lt;&amp;&gt;&#13;</t></is>'
    );
  });
  it("applies a number format per type in the plain workbook", () => {
    const plan: WorksheetPlan = {
      version: 1,
      origin: "blank",
      snapshotSha256: null,
      occupiedCells: 4,
      sheets: [
        {
          ...planned([], [cell(1, 1, "date", "2026-01-05"), cell(1, 2, "integer", 3), cell(1, 3, "decimal", "1.5")]),
          merges: [{ top: 2, left: 1, bottom: 2, right: 3 }],
        },
      ],
    };
    const sheet = defined(renderPlannedWorkbook(plan, "T").getWorksheet("S"), "sheet S");
    expect(["A1", "B1", "C1"].map((a) => sheet.getCell(a).numFmt)).toEqual([
      "dd/mm/yyyy",
      "#,##0",
      "0.###############",
    ]);
    expect(sheet.getCell("C2").isMerged).toBe(true);
    expect(() => renderPlannedWorkbook({ ...plan, origin: "imported" }, "T")).toThrow(
      expect.objectContaining({ code: "IMPORT_STYLE_PENDING" })
    );
  });
});

describe("formatting rules", () => {
  it.each<[string, Partial<FormattingRule>]>([
    ["an unknown condition field", { conditionField: "none" }],
    ["an unknown target field", { field: "none" }],
    ["text compared with a number column", { condition: { operator: "eq", value: "abc" } }],
    ["a boolean compared with a text column", { conditionField: "name", condition: { operator: "ne", value: true } }],
    ["an ordered rule on text", { conditionField: "name", condition: { operator: "lt", value: "1" } }],
  ])("refuses %s", (_name, change) => {
    expect(() => safeRuleTypes([rule(change)], table)).toThrow(config);
  });
  it("accepts blank rules on any column and ignores other sections", () => {
    const rules = [
      rule({ conditionField: "name", condition: { operator: "blank" } }),
      rule({ field: "name", condition: { operator: "eq", value: 5 } }),
      rule({ sectionKey: "other", conditionField: "none" }),
    ];
    expect(() => safeRuleTypes(rules, table)).not.toThrow();
    const flags = { ...table, columns: [{ field: "paid", type: "boolean" as const, column: 1, data: null }] };
    const paid = rule({ conditionField: "paid", condition: { operator: "eq", value: true } });
    expect(() => safeRuleTypes([paid], flags)).not.toThrow();
    expect(() =>
      safeRuleTypes([rule({ conditionField: "paid", condition: { operator: "eq", value: "yes" } })], flags)
    ).toThrow(config);
  });
  it("applies the first matching rule for the row", () => {
    const cells = [cell(2, 1, "text", "A"), cell(2, 2, "decimal", "10.00")];
    const patch = (...rules: FormattingRule[]) =>
      conditionalPatch(rules, table, 2, 1, (r, c) => cells.find((x) => x.row === r && x.column === c));
    const italic = { italic: true };
    expect(patch(rule({ condition: { operator: "eq", value: 10 } }))).toEqual({ bold: true });
    expect(patch(rule({ condition: { operator: "ne", value: "10" } }), rule({ style: italic }))).toEqual(italic);
    expect(patch(rule({ condition: { operator: "gte", value: "10" } }))).toEqual({ bold: true });
    expect(patch(rule({ condition: { operator: "lte", value: "9.99" } }))).toEqual({});
    expect(patch(rule({ field: "amount" }))).toEqual({});
    expect(patch(rule({ conditionField: "name", condition: { operator: "notBlank" } }))).toEqual({ bold: true });
    expect(() => patch(rule({ conditionField: "name", condition: { operator: "eq", value: true } }))).toThrow(config);
    expect(() => patch(rule({ condition: { operator: "eq", value: "x" } }))).toThrow(config);
    expect(() => patch(rule({ conditionField: "gone" }))).toThrow(config);
  });
});

describe("row roles and dimensions", () => {
  it("names each row and picks the matching sample row", () => {
    const empty = { ...table, data: null, empty: row(2), footer: null };
    expect([1, 2, 3, 4].map((r) => roleAt(table, r))).toEqual(["header", "detail", "detail", "footer"]);
    expect([roleAt(empty, 2), roleAt(label, 1)]).toEqual(["empty", "label"]);
    const sample: ImportedStyleSample = {
      sectionKey: "table",
      sourceColumn: 1,
      allowDefaultStyle: false,
      labelRow: 9,
      headerRow: 1,
      detailRows: [2, 3],
      footerRow: 5,
    };
    expect(sampleRow(sample, label, "label", 1)).toBe(9);
    expect(sampleRow(sample, table, "detail", 3)).toBe(3);
    expect(sampleRow(sample, empty, "empty", 2)).toBe(2);
    expect(sampleRow({ ...sample, emptyRow: 7 }, empty, "empty", 2)).toBe(7);
    expect(() => sampleRow({ ...sample, footerRow: undefined }, table, "footer", 4)).toThrow(config);
  });
  it("gives dates and whole numbers their own default format", () => {
    expect(defaultStyle("detail", cell(1, 1, "date", null))).toEqual({ numberFormat: "date" });
    expect(defaultStyle("detail", cell(1, 1, "integer", null))).toEqual({ numberFormat: "integer" });
    expect(defaultStyle("label")).toEqual({ bold: true });
    expect(defaultStyle("footer", cell(1, 1, "decimal", null))).toMatchObject({ numberFormat: "decimal", bold: true });
  });
  it("keeps explicit dimensions and refuses impossible ones", () => {
    const sizes = new Map<number, number>();
    setDimension(sizes, 1, undefined, 255, new Map());
    setDimension(sizes, 2, "9", 255, new Map([[2, 30]]));
    setDimension(sizes, 3, "12.5", 255, new Map());
    expect([...sizes]).toEqual([[3, 12.5]]);
    for (const raw of ["0", "256", "wide"]) expect(() => setDimension(sizes, 4, raw, 255, new Map())).toThrow(config);
    expect(() => setDimension(sizes, 3, "13", 255, new Map())).toThrow(config);
  });
});

describe("worksheet formatting", () => {
  const cells = [cell(2, 1, "text", "A"), cell(2, 2, "decimal", "5")];
  it("applies overrides to the chosen section, role and field only", () => {
    const styles = new StyleRegistry();
    const override = (change: object) => ({ sectionKey: "table", role: "detail", style: { italic: true }, ...change });
    const xml = formatWorksheet(
      planned([table], cells, {
        overrides: [
          override({ field: "amount" }),
          override({ role: "header" }),
          override({ sectionKey: "other", role: "all" }),
        ],
        rowHeights: [{ row: 9, height: 40 }],
      }),
      styles
    );
    const italic = (address: string) => {
      const xf = collection(styles, "cellXfs")[styleOf(xml, address)];
      return collection(styles, "fonts")[Number(xf.attrs.fontId)].children.some((n) => n.name === "i");
    };
    expect(["A1", "B1", "A2", "B2", "B4"].map(italic)).toEqual([true, true, false, true, false]);
    expect(xml).toContain('<row r="9" ht="40" customHeight="1"/>');
  });

  const source = (merges: CellRectangle[] = []): SourceStyleSheet => {
    const node = (xml: string): XmlNode => parseXml(Buffer.from(`<x xmlns="${NS}">${xml}</x>`)).children[0];
    const styles = [1, 2, 3, 4].flatMap((r) => [1, 2].map((c): [string, number] => [`${r}:${c}`, 0]));
    return {
      root: node("<worksheet><pageMargins left='1'/><sheetFormatPr defaultRowHeight='15'/></worksheet>"),
      cellStyles: new Map(styles),
      rows: new Map([[1, node("<row r='1' ht='22'/>")]]),
      columns: [node("<col min='1' max='1' width='18'/>")],
      merges,
    };
  };
  const imported = (sample: object, extra: object = {}) => ({
    imported: {
      sourceSheet: "L",
      reviewedOmissions: true,
      samples: [{ sectionKey: "table", sourceColumn: 1, headerRow: 1, detailRows: [2], footerRow: 4, ...sample }],
      ...extra,
    },
  });
  const run = (section: SectionRange, sample: object, merges: CellRectangle[] = [], extra: object = {}) =>
    formatWorksheet(planned([section], cells, imported(sample, extra)), new StyleRegistry(), source(merges));

  it("copies the source page settings and sizes, unless told not to", () => {
    const xml = run(table, {});
    expect(xml).toContain('<pageMargins left="1"/>');
    expect(xml).toContain('<sheetFormatPr defaultRowHeight="15"/>');
    expect(xml).toContain('<col min="1" max="1" width="18" customWidth="1"/>');
    expect(xml).toContain('<row r="1" ht="22" customHeight="1">');
    expect(run(table, {}, [], { preserveSheetSettings: false })).not.toContain("pageMargins");
  });
  it("refuses incomplete samples and unsupported merges", () => {
    expect(() => run(table, { sectionKey: "other" })).toThrow(config);
    expect(() => run(table, { headerRow: undefined })).toThrow(config);
    expect(() => run(table, { footerRow: undefined })).toThrow(config);
    expect(() => run(table, { sourceColumns: [1] })).toThrow(config);
    expect(() => run(label, { sectionKey: "title" })).toThrow(config);
    expect(() => run(table, {}, [row(2)])).toThrow(config);
    expect(run(table, { flattenSourceMerges: true }, [row(2)])).toContain('r="B2"');
    expect(run(table, {}, [row(9), row(2, 3, 4)])).toContain('r="B2"');
  });
  it("lets a label inherit a source merge of exactly its own shape", () => {
    const title = { sectionKey: "title", labelRow: 3 };
    expect(cellsOf(run(label, title, [row(3)])).map((c) => c.attrs.r)).toEqual(["A1", "B1"]);
    expect(() => run(label, title, [row(3, 1, 3)])).toThrow(config);
    expect(() => run(label, { ...title, sourceColumns: [2, 1] }, [row(3)])).toThrow(config);
  });
});
