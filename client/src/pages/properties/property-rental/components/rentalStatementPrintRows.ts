import { rentalPeriodRange } from "../rentalPeriodRange";
import { monthShortName, formatDate } from "@/lib/format/dates";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
import type { LedgerRow, Payment } from "../types";
import { fmtMoneyCurrency } from "../utils";
import { escapeHtml } from "@shared/escapeHtml";
import { propertyRentalText } from "@/i18n/catalog/property-rental";

export function printHistoricalEvidence(statement?: FormerRentalStatement) {
  if (!statement) return "";
  return formerStatementTables(statement)
    .filter((_, index) => index !== 1)
    .map((table) => {
      const headers = table.headers.map((label) => `<th>${escapeHtml(label)}</th>`).join("");
      const rows = table.rows.map((row) => {
        const cells = row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("");
        return `<tr>${cells}</tr>`;
      });
      return `<h2>${escapeHtml(table.title)}</h2><div data-mobile-matrix><table><thead><tr>${headers}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
    })
    .join("");
}

function statementAmounts(row: LedgerRow) {
  // Statements include all posted payments, including future-dated ones.
  const isDue = row.isDue ?? true;
  const paid = row.allPostedPaid ?? row.effectivePaidAmount ?? Number(row.paidAmount);
  const expected = row.expectedAsOf ?? (isDue ? Number(row.expectedAmount) : 0);
  return { isDue, expected, paid, out: Math.max(0, expected - paid), credit: Math.max(0, paid - expected) };
}

const printRange = (row: LedgerRow | Payment) => {
  const range = rentalPeriodRange(row);
  return range ? `<div style="color:#666;font-size:10px">${escapeHtml(range)}</div>` : "";
};

export function printLedgerRows(ledger: LedgerRow[], currency: string) {
  const fmtPdf = (v: number) => fmtMoneyCurrency(v, currency);

  return ledger
    .map((r) => {
      const { isDue, expected, paid, out, credit } = statementAmounts(r);
      const outColor = out > 0.005 ? "#cc0000" : credit > 0.005 ? "#006600" : "#888888";
      const statusLabel = r.status ?? (isDue ? "" : "not-due");
      return `<tr>
        <td>${monthShortName(r.month)} ${r.year}${!isDue ? ` <em style='color:#888;font-size:9px'>${escapeHtml(statusLabel)}</em>` : ""}${printRange(r)}</td>
        <td class="num">${isDue ? fmtPdf(expected) : "—"}</td>
        <td class="num">${fmtPdf(paid)}</td>
        <td class="num" style="color:${outColor};font-weight:600">${credit > 0.005 ? `${fmtPdf(credit)} CR` : fmtPdf(out)}</td>
        <td class="note">${escapeHtml(r.notes || "")}</td>
      </tr>`;
    })
    .join("");
}

export const buildPayRows = (rows: Payment[]) =>
  rows
    .map(
      (p) => `<tr>
      <td>${escapeHtml(formatDate(p.paymentDate))}</td>
      <td>${monthShortName(p.forMonth)} ${p.forYear}${printRange(p)}</td>
      <td class="num">${p.currency?.trim() ? fmtMoneyCurrency(p.amount, p.currency) : propertyRentalText("property-rental.stmtUnverified")}</td>
      <td class="note">${escapeHtml(p.notes || "")}</td>
    </tr>`
    )
    .join("");
