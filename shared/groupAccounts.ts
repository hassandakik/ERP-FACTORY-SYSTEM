// Extracted from ./netPositionWorkbook.ts
import { XL } from "./reportColors";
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

export type Group = { name: string; rows: PositionExportAccount[]; rank?: number; id: number };
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100);
export const money = (n: number) => cents(n) / 100;
export const total = (rows: PositionExportAccount[]) => rows.reduce((s, row) => s + cents(row.value), 0) / 100;

export function groupAccounts(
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

export function style(cell: ExcelJS.Cell, color: string, background: string, bold = false) {
  cell.font = { name: "Aptos", size: 11, bold, color: { argb: color } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: background } };
  cell.alignment = { vertical: "middle" };
  const edge = { style: "thin" as const, color: { argb: XL.line } };
  cell.border = { top: edge, bottom: edge, left: edge, right: edge };
}

export function banner(ws: ExcelJS.Worksheet, row: number, start: number, end: number, text: string, color: string) {
  if (end > start) ws.mergeCells(row, start, row, end);
  const cell = ws.getRow(row).getCell(start);
  cell.value = text;
  style(cell, XL.white, color, true);
  ws.getRow(row).height = 23;
}
