import type ExcelJS from "exceljs";

export interface PositionExportAccount {
  id?: number;
  name: string;
  code: string;
  category: string;
  value: number;
  breakdown?: Array<{ label: string; native?: string; usd: number }>;
}

export interface PositionExportLayoutNode {
  key: string;
  type: "group" | "ledger";
  name: string | null;
  parentKey: string | null;
  order: number;
}

export interface PositionWorkbookInput {
  companyName: string;
  periodLabel: string;
  forUs: PositionExportAccount[];
  onUs: PositionExportAccount[];
  forUsTotal: number;
  onUsTotal: number;
  equityContribution?: number;
  layout?: readonly PositionExportLayoutNode[];
  notes?: string[];
  notInLedger?: readonly { label: string; value: number; count?: number }[];
}

type Group = { name: string; rows: PositionExportAccount[]; rank?: number; id: number };
const GREEN = "FF047857";
const RED = "FFBE123C";
const NAVY = "FF1F3864";
const PALE_GREEN = "FFECFDF5";
const PALE_RED = "FFFFF1F2";
const NUM = '"$"#,##0.00;[Red]-"$"#,##0.00;"$"0.00';
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100);
const money = (n: number) => cents(n) / 100;
const total = (rows: PositionExportAccount[]) => rows.reduce((s, row) => s + cents(row.value), 0) / 100;

function groupAccounts(
  accounts: PositionExportAccount[],
  layout: readonly PositionExportLayoutNode[],
  reported: number
) {
  const nodes = new Map(layout.map((n) => [n.key, n]));
  const groups = new Map<string, Group>();
  for (const row of accounts) {
    if (!Number.isFinite(row.value)) throw new Error("Invalid Net Position balance");
    const parent = row.id == null ? undefined : nodes.get("ledger:" + row.id)?.parentKey;
    const display = parent ? nodes.get(parent) : undefined;
    const key = display?.type === "group" ? "display:" + display.key : "category:" + (row.category || "Other");
    let group = groups.get(key);
    if (!group) {
      group = { name: display?.name || row.category || "Other", rank: display?.order, rows: [], id: 0 };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  const ordered = [...groups.values()];
  for (const group of ordered) {
    if (group.rank != null)
      group.rows.sort(
        (a, b) => (nodes.get("ledger:" + a.id)?.order ?? 10000) - (nodes.get("ledger:" + b.id)?.order ?? 10000)
      );
  }
  ordered.sort((a, b) => {
    if (a.rank != null && b.rank != null) return a.rank - b.rank;
    if (a.rank != null) return -1;
    if (b.rank != null) return 1;
    return b.rows.reduce((s, x) => s + Math.abs(x.value), 0) - a.rows.reduce((s, x) => s + Math.abs(x.value), 0);
  });
  // Preserve the reported total without disguising any source discrepancy as a real account.
  const difference = money(reported - total(accounts));
  if (difference !== 0)
    ordered.push({
      name: "Source reconciliation (not an account)",
      rows: [
        {
          name: "Reported total less listed balances",
          code: "REPORT_DIFFERENCE",
          category: "Source reconciliation",
          value: difference,
        },
      ],
      id: 0,
    });
  ordered.forEach((group, index) => {
    group.id = index + 1;
  });
  return { groups: ordered, difference };
}

function style(cell: ExcelJS.Cell, color: string, background: string, bold = false) {
  cell.font = { name: "Aptos", size: 11, bold, color: { argb: color } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: background } };
  cell.alignment = { vertical: "middle" };
  const edge = { style: "thin" as const, color: { argb: "FFD9E2EC" } };
  cell.border = { top: edge, bottom: edge, left: edge, right: edge };
}

function banner(ws: ExcelJS.Worksheet, row: number, start: number, end: number, text: string, color: string) {
  if (end > start) ws.mergeCells(row, start, row, end);
  const cell = ws.getRow(row).getCell(start);
  cell.value = text;
  style(cell, "FFFFFFFF", color, true);
  ws.getRow(row).height = 23;
}

function amount(cell: ExcelJS.Cell, value: number | ExcelJS.CellFormulaValue, color: string, fill: string) {
  cell.value = value;
  cell.numFmt = NUM;
  style(cell, color, fill, true);
  cell.alignment = { horizontal: "right", vertical: "middle" };
}

function summaryFormula(table: string, group?: number) {
  return (
    "ROUND(SUMIFS(" +
    table +
    "[Balance USD]," +
    table +
    '[Include],"Yes",' +
    table +
    '[Account],"<>"' +
    (group === undefined ? "" : "," + table + "[Group ID]," + group) +
    "),2)"
  );
}

function writeGroup(
  ws: ExcelJS.Worksheet,
  row: number,
  start: number,
  labelEnd: number,
  valueCol: number,
  group: Group,
  table: string,
  color: string,
  pale: string
) {
  if (labelEnd > start) ws.mergeCells(row, start, row, labelEnd);
  const label = ws.getRow(row).getCell(start);
  label.value = group.name;
  style(label, color, pale, true);
  amount(
    ws.getRow(row).getCell(valueCol),
    { formula: summaryFormula(table, group.id), result: total(group.rows) },
    color,
    pale
  );
}

function writeTable(
  ws: ExcelJS.Worksheet,
  startRow: number,
  startCol: number,
  groups: Group[],
  name: string,
  color: string,
  theme: NonNullable<ExcelJS.TableStyleProperties["theme"]>
) {
  const rows = groups.flatMap((group) =>
    group.rows.map((a) => [
      a.name,
      group.name,
      a.code || "",
      (a.breakdown || [])
        .filter((line) => line.native)
        .map((line) => line.label + ": " + line.native)
        .join("; ")
        .slice(0, 32767),
      money(a.value),
      "Yes",
      group.id,
    ])
  );
  // A blank table row keeps structured references valid even with no accounts.
  const tableRows = rows.length ? rows : [["", "", "", "", null, "Yes", null]];
  ws.addTable({
    name,
    ref: ws.getRow(startRow).getCell(startCol).address,
    headerRow: true,
    totalsRow: false,
    style: { theme, showRowStripes: true },
    columns: ["Account", "Group", "Code", "Native detail", "Balance USD", "Include", "Group ID"].map((label) => ({
      name: label,
      filterButton: label !== "Group ID",
    })),
    rows: tableRows,
  });
  for (let i = 0; i < 7; i++) style(ws.getRow(startRow).getCell(startCol + i), "FFFFFFFF", color, true);
  for (let i = 0; i < tableRows.length; i++) {
    const row = ws.getRow(startRow + 1 + i);
    row.getCell(startCol + 4).numFmt = NUM;
    row.getCell(startCol + 4).alignment = { horizontal: "right" };
    row.getCell(startCol + 3).alignment = { wrapText: true, vertical: "middle" };
    row.getCell(startCol + 5).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Yes,No"'],
      showErrorMessage: true,
      errorTitle: "Include account",
      error: "Choose Yes or No.",
    };
  }
}

function addPositionSheets(wb: ExcelJS.Workbook, companyName: string, periodLabel: string) {
  const overview = wb.addWorksheet("Overview", { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  const detail = wb.addWorksheet("Detailed", { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  overview.columns = [{ width: 48 }, { width: 22 }, { width: 4 }, { width: 48 }, { width: 22 }];
  detail.columns = [
    { width: 34 },
    { width: 26 },
    { width: 17 },
    { width: 25 },
    { width: 20 },
    { width: 12 },
    { width: 10, hidden: true },
    { width: 4 },
    { width: 34 },
    { width: 26 },
    { width: 17 },
    { width: 25 },
    { width: 20 },
    { width: 12 },
    { width: 10, hidden: true },
  ];
  banner(overview, 1, 1, 5, companyName + " — Net Position Overview", NAVY);
  banner(detail, 1, 1, 15, companyName + " — Net Position Detailed", NAVY);
  overview.mergeCells("A2:E2");
  overview.getRow(2).getCell(1).value = periodLabel;
  detail.mergeCells("A2:O2");
  detail.getRow(2).getCell(1).value =
    periodLabel +
    " • Edit balances, clear account names, or choose No in Include. To remove one side only, delete its table rows, not whole worksheet rows.";
  banner(overview, 3, 1, 2, "WHAT WE HAVE", GREEN);
  banner(overview, 3, 4, 5, "WHAT WE OWE", RED);
  banner(detail, 3, 1, 6, "WHAT WE HAVE", GREEN);
  banner(detail, 3, 9, 14, "WHAT WE OWE", RED);
  return { overview, detail };
}

function writePositionTotals(
  overview: ExcelJS.Worksheet,
  detail: ExcelJS.Worksheet,
  totals: { forUsTotal: number; onUsTotal: number; equity: number; net: number }
) {
  const { forUsTotal, onUsTotal, equity, net } = totals;
  overview.getRow(4).getCell(1).value = "Total Assets";
  overview.getRow(4).getCell(4).value = "Total Liabilities";
  amount(overview.getRow(4).getCell(2), { formula: "Detailed!E4", result: money(forUsTotal) }, GREEN, PALE_GREEN);
  amount(overview.getRow(4).getCell(5), { formula: "Detailed!M4", result: money(onUsTotal) }, RED, PALE_RED);
  detail.mergeCells("A4:D4");
  detail.mergeCells("I4:L4");
  detail.getRow(4).getCell(1).value = "Total Assets";
  detail.getRow(4).getCell(9).value = "Total Liabilities";
  amount(
    detail.getRow(4).getCell(5),
    { formula: summaryFormula("NPAssets"), result: money(forUsTotal) },
    GREEN,
    PALE_GREEN
  );
  amount(
    detail.getRow(4).getCell(13),
    { formula: summaryFormula("NPLiabilities"), result: money(onUsTotal) },
    RED,
    PALE_RED
  );
  overview.getRow(5).getCell(1).value = "Partner equity contribution (if applicable)";
  amount(overview.getRow(5).getCell(2), { formula: "Detailed!E5", result: equity }, NAVY, "FFF1F5F9");
  detail.mergeCells("A5:D5");
  detail.getRow(5).getCell(1).value = "Partner equity contribution (if applicable)";
  amount(detail.getRow(5).getCell(5), equity, NAVY, "FFF1F5F9");
  overview.getRow(6).getCell(1).value = "NET POSITION";
  amount(overview.getRow(6).getCell(2), { formula: "ROUND(B4-E4+B5,2)", result: net }, NAVY, "FFE2E8F0");
  detail.mergeCells("A6:D6");
  detail.getRow(6).getCell(1).value = "NET POSITION";
  amount(detail.getRow(6).getCell(5), { formula: "ROUND(E4-M4+E5,2)", result: net }, NAVY, "FFE2E8F0");
  for (const [sheet, address] of [
    [overview, "B6"],
    [detail, "E6"],
  ] as const) {
    const atLeastZero: ExcelJS.CellIsRuleType = {
      type: "cellIs",
      formulae: [0],
      priority: 1,
      style: { font: { bold: true, color: { argb: GREEN } } },
    };
    // ExcelJS types omit this valid OOXML operator; the writer emits it as given.
    Reflect.set(atLeastZero, "operator", "greaterThanOrEqual");
    sheet.addConditionalFormatting({
      ref: address,
      rules: [
        atLeastZero,
        {
          type: "cellIs",
          operator: "lessThan",
          formulae: [0],
          priority: 2,
          style: { font: { bold: true, color: { argb: RED } } },
        },
      ],
    });
  }
}

function writePositionNotes(
  overview: ExcelJS.Worksheet,
  firstRow: number,
  input: PositionWorkbookInput,
  hasDifference: boolean
) {
  let noteRow = firstRow;
  const notes = [...(input.notes || [])];
  if (hasDifference)
    notes.push(
      "Source reconciliation: the report total differs from the sum of the supplied account rows. The explicit reconciliation line preserves the reported opening total; it is not a posted account."
    );
  notes.push(
    "Edit the Detailed sheet; the Overview, group subtotals and both Net Position totals recalculate automatically. No ERP balances are changed."
  );
  for (const note of notes) {
    overview.mergeCells(noteRow, 1, noteRow, 5);
    const cell = overview.getRow(noteRow++).getCell(1);
    cell.value = note;
    cell.alignment = { wrapText: true, vertical: "middle" };
    cell.font = { italic: true, color: { argb: "FF475569" } };
    overview.getRow(noteRow - 1).height = Math.max(28, Math.ceil(note.length / 130) * 16);
  }
  if (input.notInLedger?.length) {
    banner(overview, ++noteRow, 1, 5, "Not yet in the ledger (not included in the net position)", NAVY);
    for (const line of input.notInLedger) {
      const row = overview.getRow(++noteRow);
      row.getCell(1).value = line.label;
      row.getCell(2).value = money(line.value);
      row.getCell(2).numFmt = NUM;
      row.getCell(4).value = line.count == null ? "" : line.count + " items";
    }
  }
}

/** Two independent account tables are the sole editable source of both sheets' totals.
 * Keep structured references (not fixed row addresses) so Excel table-row deletion,
 * blanked account names and edits are all reflected without touching the other side.
 */
export function populateNetPositionWorkbook(wb: ExcelJS.Workbook, input: PositionWorkbookInput) {
  const { companyName, periodLabel, forUsTotal, onUsTotal } = input;
  if (![forUsTotal, onUsTotal, input.equityContribution ?? 0].every(Number.isFinite)) {
    throw new Error("Invalid Net Position total");
  }
  const have = groupAccounts(input.forUs, input.layout || [], forUsTotal);
  const owe = groupAccounts(input.onUs, input.layout || [], onUsTotal);
  const equity = money(input.equityContribution ?? 0);
  const net = money(forUsTotal - onUsTotal + equity);
  wb.creator = companyName;
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const { overview, detail } = addPositionSheets(wb, companyName, periodLabel);

  writePositionTotals(overview, detail, { forUsTotal, onUsTotal, equity, net });
  banner(overview, 8, 1, 2, "Assets by group", GREEN);
  banner(overview, 8, 4, 5, "Liabilities by group", RED);
  banner(detail, 8, 1, 6, "Assets by group", GREEN);
  banner(detail, 8, 9, 14, "Liabilities by group", RED);
  have.groups.forEach((group, i) => {
    writeGroup(overview, 9 + i, 1, 1, 2, group, "NPAssets", GREEN, PALE_GREEN);
    writeGroup(detail, 9 + i, 1, 4, 5, group, "NPAssets", GREEN, PALE_GREEN);
  });
  owe.groups.forEach((group, i) => {
    writeGroup(overview, 9 + i, 4, 4, 5, group, "NPLiabilities", RED, PALE_RED);
    writeGroup(detail, 9 + i, 9, 12, 13, group, "NPLiabilities", RED, PALE_RED);
  });
  const bottom = 9 + Math.max(have.groups.length, owe.groups.length);
  banner(detail, bottom + 1, 1, 6, "Individual asset accounts — editable", GREEN);
  banner(detail, bottom + 1, 9, 14, "Individual liability accounts — editable", RED);
  writeTable(detail, bottom + 2, 1, have.groups, "NPAssets", GREEN, "TableStyleMedium4");
  writeTable(detail, bottom + 2, 9, owe.groups, "NPLiabilities", RED, "TableStyleMedium3");
  writePositionNotes(overview, bottom + 1, input, !!(have.difference || owe.difference));
  return wb;
}
