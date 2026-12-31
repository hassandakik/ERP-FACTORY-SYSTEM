import { escapeHtml } from "@shared/escapeHtml";
import { PRINT, reportPrintCss } from "@shared/printStyles";
import { useMemo } from "react";
import { exportFileName } from "@/lib/exportFile";
import { POPUP_BLOCKED_TOAST } from "@/lib/popupBlockedToast";
import { printDocument } from "@/lib/printDocument";
import type { PayrollRun } from "./types";
import { getRunDateHeaders } from "./erpRunPayrollDates";
import { useERPRunPayrollMutations } from "./useERPRunPayrollMutations";
import { useERPRunPayrollTemplateRows } from "./useERPRunPayrollTemplateRows";
import { formatFixed } from "@/lib/format/numbers";
import { payrollText } from "@/i18n/catalog/payroll";
import { dCell, hCell, totCell } from "./payrollExcelCells";

export function useERPRunPayrollModel() {
  const erpRunPayrollMutations = useERPRunPayrollMutations(printRun);
  const { hs, payRunMutation, deleteRunMutation, undoRunMutation, getWorkerCodeById } = erpRunPayrollMutations;

  const erpRunPayrollTemplateRows = useERPRunPayrollTemplateRows({ getWorkerCodeById });
  const { getRunTemplateRows } = erpRunPayrollTemplateRows;

  // ── Print (payroll amounts template) ──────────────────────────────────────
  function printRun(run: PayrollRun) {
    const items = run.items || [];
    const totalBase = items.reduce((s, it) => s + parseFloat(it.baseSalary || "0"), 0);
    const totalDed = items.reduce((s, it) => s + parseFloat(it.deduction || "0"), 0);
    const totalPayrollDed = items.reduce((s, it) => s + parseFloat(it.payrollDeduction || "0"), 0);
    const totalNet = items.reduce((s, it) => s + parseFloat(it.netPay || "0"), 0);
    const hasDed = totalDed > 0;
    const hasPayrollDed = totalPayrollDed > 0;
    const cur = hs.selectedCompany?.displayCurrency || "$";
    const unit = `${cur}\u00A0`;

    const statusBadge =
      run.status === "PAID"
        ? `<span style="background:${PRINT.success};color:${PRINT.white};font-weight:700;padding:2px 10px;border-radius:4px;font-size:11px">PAID</span>`
        : `<span style="background:${PRINT.warning};color:${PRINT.white};font-weight:700;padding:2px 10px;border-radius:4px;font-size:11px">DRAFT</span>`;

    const TH = (txt: string, align = "right") =>
      `<th style="background:${PRINT.brand};color:${PRINT.white};font-weight:700;font-size:10px;padding:6px 8px;text-align:${align};border:1px solid ${PRINT.line};white-space:nowrap">${txt}</th>`;

    const headerCols = [
      TH(payrollText("payroll.name"), "left"),
      TH(payrollText("payroll.group"), "left"),
      TH(payrollText("payroll.baseSalary")),
    ];
    if (hasDed) headerCols.push(TH(payrollText("payroll.advanceDeduction2")));
    if (hasPayrollDed) headerCols.push(TH(payrollText("payroll.payrollDeduction")));
    headerCols.push(TH(payrollText("payroll.netPay")));

    const bodyRows = items
      .map((it, i) => {
        const bg = i % 2 === 0 ? PRINT.white : PRINT.panel;
        const ded = parseFloat(it.deduction || "0");
        const payrollDed = parseFloat(it.payrollDeduction || "0");
        const TD = (txt: string, align = "right", bold = false) =>
          `<td style="border:1px solid ${PRINT.line};padding:5px 8px;text-align:${align};background:${bg};font-size:10px;${bold ? "font-weight:700;" : ""}">${txt}</td>`;
        const cells = [
          TD(escapeHtml(it.employeeName), "left", true),
          TD(escapeHtml(it.groupName || "—"), "left"),
          TD(`${unit}${formatFixed(parseFloat(it.baseSalary || "0"))}`),
        ];
        if (hasDed)
          cells.push(TD(ded > 0 ? `<span style="color:${PRINT.danger}">-${unit}${formatFixed(ded)}</span>` : "—"));
        if (hasPayrollDed)
          cells.push(
            TD(payrollDed > 0 ? `<span style="color:${PRINT.warning}">-${unit}${formatFixed(payrollDed)}</span>` : "—")
          );
        cells.push(TD(`<strong>${unit}${formatFixed(parseFloat(it.netPay || "0"))}</strong>`));
        return `<tr>${cells.join("")}</tr>`;
      })
      .join("");

    const totalCells = [
      `<td colspan="2" style="border:1px solid ${PRINT.line};padding:5px 8px;font-weight:700;font-size:10px;background:${PRINT.brand};color:${PRINT.white};text-align:left">${payrollText("payroll.printTotalWorkers", { count: items.length })}</td>`,
      `<td style="border:1px solid ${PRINT.line};padding:5px 8px;font-weight:700;font-size:10px;background:${PRINT.brand};color:${PRINT.white};text-align:right">${unit}${formatFixed(totalBase)}</td>`,
    ];
    if (hasDed)
      totalCells.push(
        `<td style="border:1px solid ${PRINT.line};padding:5px 8px;font-weight:700;font-size:10px;background:${PRINT.danger};color:${PRINT.white};text-align:right">-${unit}${formatFixed(totalDed)}</td>`
      );
    if (hasPayrollDed)
      totalCells.push(
        `<td style="border:1px solid ${PRINT.line};padding:5px 8px;font-weight:700;font-size:10px;background:${PRINT.warning};color:${PRINT.white};text-align:right">-${unit}${formatFixed(totalPayrollDed)}</td>`
      );
    totalCells.push(
      `<td style="border:1px solid ${PRINT.line};padding:5px 8px;font-weight:700;font-size:11px;background:${PRINT.success};color:${PRINT.white};text-align:right">${unit}${formatFixed(totalNet)}</td>`
    );

    const notesRow = run.notes
      ? `<p style="margin:6px 0 0;font-size:10px;color:${PRINT.muted}"><strong>${payrollText("payroll.printNotes")}</strong> ${escapeHtml(run.notes)}</p>`
      : "";

    const html = `<!DOCTYPE html><html><head><title>${payrollText("payroll.workerSalaries")} — ${run.date}</title>
      <style>${reportPrintCss({ margin: "12mm", fontSize: "11px" })}</style>
      </head><body>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
        <div>
          <h2 style="margin:0 0 4px;font-size:15px">${payrollText("payroll.workerSalaries")}</h2>
          <div style="font-size:11px;color:${PRINT.muted}"><strong>${payrollText("payroll.date")}:</strong> ${run.date} &nbsp; ${statusBadge}</div>
          ${notesRow}
        </div>
        <div style="font-size:11px;color:${PRINT.muted};text-align:right">
          <div><strong>${payrollText("payroll.workers")}:</strong> ${items.length}</div>
          <div style="margin-top:2px;font-size:13px;font-weight:700">${payrollText("payroll.total")} ${unit}${formatFixed(totalNet)}</div>
        </div>
      </div>
      <table>
        <thead><tr>${headerCols.join("")}</tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr>${totalCells.join("")}</tr></tfoot>
      </table>
      <div class="no-print" style="margin-top:14px;text-align:right">
        <button data-print-button style="padding:6px 16px;background:${PRINT.brand};color:${PRINT.white};border:none;border-radius:4px;cursor:pointer;font-size:12px">${payrollText("payroll.print")}</button>
      </div>
          </body></html>`;
    printDocument(html, { printButtons: true, onBlocked: () => hs.toast(POPUP_BLOCKED_TOAST) });
  }

  // ── Excel export (payroll amounts) ─────────────────────────────────────────
  async function exportRunExcel(run: PayrollRun) {
    const XLSXStyle = await import("xlsx-js-style");
    const XLSX = XLSXStyle.default ?? XLSXStyle;

    const items = run.items || [];
    const hasDed = items.some((it) => parseFloat(it.deduction || "0") > 0);
    const cur = hs.selectedCompany?.displayCurrency || "$";
    const fmtN = (n: number) => `${cur} ${n.toFixed(2)}`;

    const headers = [
      hCell(payrollText("payroll.name")),
      hCell(payrollText("payroll.group")),
      hCell(payrollText("payroll.baseSalary")),
    ];
    if (hasDed) headers.push(hCell(payrollText("payroll.deduction")));
    headers.push(hCell(payrollText("payroll.netPay")));

    const wsData: Array<Array<ReturnType<typeof hCell>>> = [headers];

    let totalBase = 0,
      totalDed = 0,
      totalNet = 0;
    items.forEach((it, i) => {
      const isAlt = i % 2 === 1;
      const base = parseFloat(it.baseSalary || "0");
      const ded = parseFloat(it.deduction || "0");
      const net = parseFloat(it.netPay || "0");
      totalBase += base;
      totalDed += ded;
      totalNet += net;
      const row = [
        dCell(it.employeeName, isAlt, { bold: true }),
        dCell(it.groupName || "—", isAlt),
        dCell(fmtN(base), isAlt, { right: true }),
      ];
      if (hasDed)
        row.push(dCell(ded > 0 ? `-${fmtN(ded)}` : "—", isAlt, { right: true, color: ded > 0 ? "B91C1C" : "000000" }));
      row.push(dCell(fmtN(net), isAlt, { bold: true, right: true }));
      wsData.push(row);
    });

    const totRow = [
      totCell(`Total (${items.length} workers)`, "111111"),
      totCell("", "111111"),
      totCell(fmtN(totalBase), "111111"),
    ];
    if (hasDed) totRow.push(totCell(`-${fmtN(totalDed)}`, "B91C1C"));
    totRow.push(totCell(fmtN(totalNet), "16A34A"));
    wsData.push(totRow);

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws["!cols"] = [{ wch: 22 }, { wch: 14 }, { wch: 13 }, ...(hasDed ? [{ wch: 13 }] : []), { wch: 13 }];
    ws["!freeze"] = { xSplit: 0, ySplit: 1 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll");
    XLSX.writeFile(wb, exportFileName(`payroll ${run.id}`, "xlsx", { date: run.date }));
  }

  const isLoading = hs.empLoading || hs.groupsLoading;
  const totalSelectedBase = useMemo(
    () => Array.from(hs.selectedWorkers).reduce((s, id) => s + parseFloat(hs.workerById[id]?.monthlySalary || "0"), 0),
    [hs.selectedWorkers, hs.workerById]
  );
  const previewTotalNet = useMemo(() => hs.previewItems.reduce((s, it) => s + it.netPay, 0), [hs.previewItems]);
  const previewTotalBase = useMemo(() => hs.previewItems.reduce((s, it) => s + it.baseSalary, 0), [hs.previewItems]);

  return {
    canChangeExistingRecords: hs.recordChanges.allowed,
    canCreate: hs.recordChanges.canCreate,
    changeDisabledReason: hs.recordChanges.reason,
    activeTab: hs.activeTab,
    setActiveTab: hs.setActiveTab,
    searchQuery: hs.searchQuery,
    setSearchQuery: hs.setSearchQuery,
    expandedGroups: hs.expandedGroups,
    selectedWorkers: hs.selectedWorkers,
    setSelectedWorkers: hs.setSelectedWorkers,
    step: hs.step,
    setStep: hs.setStep,
    previewItems: hs.previewItems,
    setPreviewItems: hs.setPreviewItems,
    previewDate: hs.previewDate,
    setPreviewDate: hs.setPreviewDate,
    previewNotes: hs.previewNotes,
    setPreviewNotes: hs.setPreviewNotes,
    payDialogRun: hs.payDialogRun,
    setPayDialogRun: hs.setPayDialogRun,
    payAccountId: hs.payAccountId,
    setPayAccountId: hs.setPayAccountId,
    deleteRunId: hs.deleteRunId,
    setDeleteRunId: hs.setDeleteRunId,
    undoRunId: hs.undoRunId,
    setUndoRunId: hs.setUndoRunId,
    isDeveloper: hs.isDeveloper,
    payrollRuns: hs.payrollRuns,
    runsLoading: hs.runsLoading,
    cashAccounts: hs.cashAccounts,
    workers: hs.workers,
    workerGroups: hs.workerGroups,
    ungroupedWorkers: hs.ungroupedWorkers,
    advanceBalanceByEmployee: hs.advanceBalanceByEmployee,
    filtered: hs.filtered,
    workerById: hs.workerById,
    toggleGroup: hs.toggleGroup,
    toggleWorker: hs.toggleWorker,
    toggleGroupSelection: hs.toggleGroupSelection,
    enterPreview: hs.enterPreview,
    updateDeduction: hs.updateDeduction,
    saveDraftMutation: hs.saveDraftMutation,
    payRunMutation,
    deleteRunMutation,
    undoRunMutation,
    getRunDateHeaders,
    getRunTemplateRows,
    printRun,
    exportRunExcel,
    isLoading,
    totalSelectedBase,
    previewTotalNet,
    previewTotalBase,
    formatAmount: hs.formatAmount,
  };
}
