// Extracted from ./TransporterStatementModel.tsx
import { formatDateTime } from "@/lib/format";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback } from "react";
import type { StatementRow } from "./types";
import { captureStatementCard } from "./captureStatementCard";
import { today } from "./utils";
import type { useTransporterStatementData } from "./useTransporterStatementData";
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { transporterstatementText } from "@/i18n/catalog/transporterstatement";

/** Why the picture was not saved. */
const exportFailedMessage = (err: unknown) => ({
  title: transporterstatementText("transporterstatement.exportFailed"),
  description: getErrorDetails(err).message,
  variant: "destructive" as const,
});

/** Column headings of the statement picture. */
const headingCells = (th: (align?: string) => string) =>
  (["imgDate", "imgDescription", "imgPlate", "imgDebit", "imgCredit", "imgBalance", "imgDue", "imgStatus"] as const)
    .map(
      (h, idx) =>
        `<th style="${th(idx >= 3 && idx <= 5 ? "right" : "left")}">${transporterstatementText(`transporterstatement.${h}`)}</th>`
    )
    .join("");

/** Payment status of a row as coloured text. */
const statusLabelWith = (fmtAmt2: (v: string | null) => string) => (row: StatementRow) => {
  if (row.status === "paid")
    return `<span style="color:#059669;font-weight:600">${transporterstatementText("transporterstatement.paid")}</span>`;
  if (row.status === "partial") {
    const rem = parseFloat(row.credit || "0") - parseFloat(row.paidAmount || "0");
    return `<span style="color:#b45309;font-weight:600">${transporterstatementText("transporterstatement.imgPartialLeft", { amount: fmtAmt2(rem.toFixed(2)) })}</span>`;
  }
  return `<span style="color:#dc2626;font-weight:600">${transporterstatementText("transporterstatement.unpaid")}</span>`;
};

export function useTransporterStatementPdfExport({
  transporters,
  selectedAccountId,
  statement,
  dateFrom,
  dateTo,
  stats,
  setPdfExporting,
  toast,
}: Pick<
  ReturnType<typeof useTransporterStatementData>,
  "transporters" | "selectedAccountId" | "statement" | "dateFrom" | "dateTo" | "stats" | "setPdfExporting" | "toast"
>) {
  const displayAmount = useDisplayUsdNumberFormatter();
  const selectedTransporter = transporters.find((t) => String(t.id) === selectedAccountId);

  // Build an off-screen, light-themed HTML card for capture
  const buildCapture = useCallback(() => {
    if (!statement || !selectedTransporter) return null;

    const { esc, fmt, fmtAmt2 } = statementCaptureFormatters(displayAmount);

    const periodStr =
      [dateFrom, dateTo].filter(Boolean).join(" → ") || transporterstatementText("transporterstatement.allTime");
    const closingBal = parseFloat(statement.closingBalance ?? "0");
    const closingSide = closingBal > 0 ? " Cr" : closingBal < 0 ? " Dr" : "";

    const th = (align = "left") =>
      `padding:6px 9px;font-size:11px;font-weight:700;text-align:${align};` +
      `background:#0d7c66;color:#ffffff;border:1px solid rgba(0,0,0,0.15);white-space:nowrap;`;

    const td = (align = "left", color = "#111827", bold = false) =>
      `font-size:11px;padding:5px 9px;text-align:${align};color:${color};` +
      `font-weight:${bold ? "700" : "400"};border:1px solid #e5e7eb;white-space:nowrap;`;

    const statusLabel = statusLabelWith(fmtAmt2);

    const openBal = parseFloat(statement.openingBalance ?? "0");

    let rowsHtml = `<tr style="background:#f9fafb">
      <td style="${td()};color:#6b7280;font-style:italic"></td>
      <td style="${td()};color:#6b7280;font-style:italic">${transporterstatementText("transporterstatement.imgOpening")}</td>
      <td style="${td()}"></td><td style="${td()}"></td><td style="${td()}"></td>
      <td style="${td("right", "#374151", true)}">${fmt(String(openBal))}</td>
      <td style="${td()}"></td><td style="${td()}"></td>
    </tr>`;

    statement.rows.forEach((row, i) => {
      const bal = parseFloat(row.runningBalance);
      const balColor = bal > 0 ? "#b45309" : bal < 0 ? "#059669" : "#6b7280";
      const bg = i % 2 === 0 ? "#ffffff" : "#f0faf8";
      const isOverdue = row.dateToBePaid && row.dateToBePaid < today() && row.status !== "paid";
      const rowBg = isOverdue ? "#fff1f2" : bg;
      rowsHtml += `<tr style="background:${rowBg}">
        <td style="${td()};font-family:monospace">${esc(row.date)}</td>
        <td style="${td()};max-width:280px;overflow:hidden;text-overflow:ellipsis">${esc(row.description || row.narration || row.voucherNumber)}</td>
        <td style="${td()};font-family:monospace">${esc(row.numberPlate ?? row.containerNumber ?? "—")}</td>
        <td style="${td("right", "#dc2626")}">${esc(fmtAmt2(row.debit))}</td>
        <td style="${td("right", "#059669")}">${esc(fmtAmt2(row.credit))}</td>
        <td style="${td("right", balColor, true)}">${fmt(row.runningBalance)}</td>
        <td style="${td()}">${esc(row.dateToBePaid ?? "—")}</td>
        <td style="${td()}">${statusLabel(row)}</td>
      </tr>`;
    });

    // Closing balance row
    const resolveClosingBalB45309059669 = () => (closingBal > 0 ? "#b45309" : closingBal < 0 ? "#059669" : "#374151");
    rowsHtml += `<tr style="background:#e6f7f3">
      <td style="${td()};color:#6b7280;font-style:italic"></td>
      <td style="${td("left", "#374151", true)}">${transporterstatementText("transporterstatement.imgClosing")}</td>
      <td style="${td()}"></td>
      <td style="${td("right", "#dc2626", true)}">${fmt(String(stats?.totalDebit ?? 0))}</td>
      <td style="${td("right", "#059669", true)}">${fmt(String(stats?.totalCredit ?? 0))}</td>
      <td style="${td("right", resolveClosingBalB45309059669(), true)}">${fmt(statement.closingBalance)}${closingSide}</td>
      <td style="${td()}"></td><td style="${td()}"></td>
    </tr>`;
    const W = 1060;
    const el = Object.assign(document.createElement("div"), { ariaHidden: "true" });
    el.style.cssText =
      `position:fixed;top:-9999px;left:-9999px;width:${W}px;` +
      "background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;" +
      "border:1px solid #d1d5db;border-radius:6px;overflow:hidden;";

    el.innerHTML = `
      <div style="background:#0d7c66;padding:16px 14px;text-align:center;">
        <div style="font-size:24px;font-weight:800;color:#ffffff;letter-spacing:0.04em;text-transform:uppercase;">${esc(selectedTransporter.name)}</div>
        <div style="font-size:11px;color:#ccfbf1;margin-top:3px;">${transporterstatementText("transporterstatement.imgTitle")} &nbsp;·&nbsp; ${esc(periodStr)}</div>
      </div>
      <div style="display:flex;gap:0;border-bottom:1px solid #e5e7eb;">
        <div style="flex:1;padding:10px 14px;border-right:1px solid #e5e7eb;">
          <div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:2px;">${transporterstatementText("transporterstatement.imgTotalPaid")}</div>
          <div style="font-size:15px;font-weight:700;color:#dc2626;">${fmt(String(stats?.totalDebit ?? 0))}</div>
        </div>
        <div style="flex:1;padding:10px 14px;border-right:1px solid #e5e7eb;">
          <div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:2px;">${transporterstatementText("transporterstatement.imgTotalCharged")}</div>
          <div style="font-size:15px;font-weight:700;color:#059669;">${fmt(String(stats?.totalCredit ?? 0))}</div>
        </div>
        <div style="flex:1;padding:10px 14px;">
          <div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:2px;">${transporterstatementText("transporterstatement.imgOutstanding")}</div>
          <div style="font-size:15px;font-weight:700;color:${closingBal > 0 ? "#b45309" : closingBal < 0 ? "#059669" : "#374151"};">${fmt(statement.closingBalance)}${closingSide}</div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead>
          <tr>
            ${headingCells(th)}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:5px 12px;font-size:10px;color:#9ca3af;text-align:right;">
        Dakzo Systems &nbsp;·&nbsp; ERP System &nbsp;·&nbsp; ${formatDateTime(new Date())}
      </div>`;

    document.body.appendChild(el);
    return el;
  }, [statement, selectedTransporter, dateFrom, dateTo, stats, displayAmount]);

  // Export PNG/PDF via html2canvas
  const handleExportPDF = useCallback(async () => {
    const el = buildCapture();
    if (!el) return;
    setPdfExporting(true);
    try {
      const canvas = await captureStatementCard(el);
      document.body.removeChild(el);
      const link = document.createElement("a");
      link.download = `TransporterStatement_${selectedTransporter?.name ?? "export"}_${today()}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      toast({
        title: transporterstatementText("transporterstatement.exported"),
        description: transporterstatementText("transporterstatement.statementSavedAsPng"),
      });
    } catch (err) {
      document.body.removeChild(el);
      toast(exportFailedMessage(err));
    } finally {
      setPdfExporting(false);
    }
  }, [buildCapture, selectedTransporter, toast, setPdfExporting]);
  return { selectedTransporter, buildCapture, handleExportPDF };
}

function statementCaptureFormatters(displayAmount: ReturnType<typeof useDisplayUsdNumberFormatter>) {
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const fmt = (v: string | null | undefined) => {
    if (!v) return "—";
    const n = parseFloat(v);
    if (isNaN(n)) return "—";
    return displayAmount(n, 2);
  };

  const fmtAmt2 = (v: string | null) => {
    if (!v) return "";
    const n = parseFloat(v);
    if (isNaN(n) || n === 0) return "";
    return displayAmount(n, 2);
  };
  return { esc, fmt, fmtAmt2 };
}
