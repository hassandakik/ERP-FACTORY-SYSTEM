import { formatDatePattern } from "@/lib/format/dates";
import { formerStatementTables, type FormerRentalStatement } from "@shared/formerRentalStatement";
import type { LedgerRow, Payment } from "../types";
import { fmtMoneyCurrency, MONTH_NAMES } from "../utils";

export const escapeHtml = (value: string | number) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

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

export function printLedgerRows(ledger: LedgerRow[], currency: string) {
  const fmtPdf = (v: number) => fmtMoneyCurrency(v, currency);

  return ledger
    .map((r) => {
      const { isDue, expected, paid, out, credit } = statementAmounts(r);
      const outColor = out > 0.005 ? "#cc0000" : credit > 0.005 ? "#006600" : "#888888";
      const statusLabel = r.status ?? (isDue ? "" : "not-due");
      return `<tr>
        <td>${MONTH_NAMES[r.month]} ${r.year}${!isDue ? ` <em style='color:#888;font-size:9px'>${escapeHtml(statusLabel)}</em>` : ""}</td>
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
      <td>${escapeHtml(formatDatePattern(p.paymentDate, "dd MMM yyyy"))}</td>
      <td>${MONTH_NAMES[p.forMonth]} ${p.forYear}</td>
      <td class="num">${p.currency?.trim() ? fmtMoneyCurrency(p.amount, p.currency) : "Unverified currency"}</td>
      <td class="note">${escapeHtml(p.notes || "")}</td>
    </tr>`
    )
    .join("");
