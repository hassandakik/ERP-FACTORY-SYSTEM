// Extracted from ./agentCardWaSend.ts: the HTML sections of the agent duty card sent to WhatsApp.
import { PRINT } from "@shared/printStyles";
import { formatUsd } from "@/lib/moneyDisplay";
import { fmtD } from "./helpers";
import type { AdjEntry, buildAgentCardWaRows } from "./buildAgentCardWaRows";
import type { loadAgentCardWaContext } from "./loadAgentCardWaContext";

type WaRows = ReturnType<typeof buildAgentCardWaRows>;
type Esc = ReturnType<typeof loadAgentCardWaContext>["esc"];
type PrepaidRow = WaRows["waPrepaidRows"][number];
type OpenPartialRow = WaRows["waVisibleOpenPartial"][number];
type TransitRow = WaRows["waRemainingRows"][number];

const defaultUsd0 = (amount: number) => formatUsd(amount, 0);
type AmountFormatter = (amount: number) => string;

function prepaidRowHtml(r: PrepaidRow, tdOpen: WaRows["tdOpen"], esc: Esc, usd0: AmountFormatter): string {
  return `<tr style="background:#d1fae5">
          <td style="${tdOpen("left", true)}">${esc(r.containerNumber)}</td>
          <td style="${tdOpen()}">${esc(r.supplierCode ?? r.supplierName ?? "—")}</td>
          <td style="${tdOpen()}">${esc(r.numberPlate ?? "—")}</td>
          <td style="${tdOpen("center", false, "#059669")};font-style:italic;">In Transit</td>
          <td style="${tdOpen()}">${esc(fmtD(r.borderDate))}</td>
          <td style="${tdOpen()}">${esc(r.transporter ?? "—")}</td>
          <td style="${tdOpen()}">${esc(r.location ?? "—")}</td>
          <td style="${tdOpen("right", true)}">${esc(usd0(r.dutyFee))}</td>
          <td style="${tdOpen("right", false, "#9ca3af")}">—</td>
          <td style="${tdOpen("right", true)}">${esc(usd0(r.dutyFee))}</td>
          <td style="${tdOpen("center", false, "#059669")};font-weight:700;">Prepaid</td>
        </tr>`;
}

function openPartialRowLook(r: OpenPartialRow, i: number) {
  const isPartial = r.allocationStatus === "Partially Cleared";
  const bg = isPartial ? "#fffbeb" : i % 2 === 0 ? "#ffffff" : "#f9fafb";
  const statusColor = isPartial ? "#b45309" : "#374151";
  const statusLabel = isPartial ? "Partial" : "Open";
  return { bg, statusColor, statusLabel };
}

function openPartialRowHtml(
  r: OpenPartialRow,
  i: number,
  tdOpen: WaRows["tdOpen"],
  esc: Esc,
  usd0: AmountFormatter
): string {
  const { bg, statusColor, statusLabel } = openPartialRowLook(r, i);
  return `<tr style="background:${bg}">
          <td style="${tdOpen("left", true)}">${esc(r.containerNumber)}</td>
          <td style="${tdOpen()}">${esc(r.supplierCode ?? "—")}</td>
          <td style="${tdOpen()}">${esc(r.numberPlate ?? "—")}</td>
          <td style="${tdOpen()}">${esc(fmtD(r.offloadDate ?? null))}</td>
          <td style="${tdOpen()}">${esc(fmtD(r.borderDate))}</td>
          <td style="${tdOpen()}">${esc(r.transporter ?? "—")}</td>
          <td style="${tdOpen()}">${esc(r.location ?? "—")}</td>
          <td style="${tdOpen("right", true)}">${esc(usd0(r.dutyFee))}</td>
          <td style="${tdOpen("right", false, r.clearedAmount > 0 ? "#059669" : "#9ca3af")}">${r.clearedAmount > 0 ? esc(usd0(r.clearedAmount)) : "—"}</td>
          <td style="${tdOpen("right", true)}">${esc(usd0(r.remainingAmount))}</td>
          <td style="${tdOpen("center", false, statusColor)};font-weight:600">${esc(statusLabel)}</td>
        </tr>`;
}

export function openRowsHtml(waRows: WaRows, esc: Esc, usd0: AmountFormatter = defaultUsd0): string {
  const { tdOpen, isReconciledWa, waPrepaidRows, waVisibleOpenPartial } = waRows;
  let openRowsHtml = "";
  const totalTopRows = waPrepaidRows.length + waVisibleOpenPartial.length;
  if (totalTopRows === 0) {
    openRowsHtml = `<tr><td colspan="11" style="padding:16px;text-align:center;color:#6b7280;font-style:italic;font-size:11px;border:1px solid #e5e7eb;">No open containers — account fully cleared.</td></tr>`;
  } else if (isReconciledWa && waPrepaidRows.length === 0) {
    openRowsHtml = `<tr><td colspan="11" style="padding:16px;text-align:center;color:#065f46;font-style:italic;font-size:11px;border:1px solid #a7f3d0;background:#d1fae5;">All containers reconciled by manual entries — no outstanding balance.</td></tr>`;
  } else {
    waPrepaidRows.forEach((r) => {
      openRowsHtml += prepaidRowHtml(r, tdOpen, esc, usd0);
    });
    waVisibleOpenPartial.forEach((r, i) => {
      openRowsHtml += openPartialRowHtml(r, i, tdOpen, esc, usd0);
    });
  }
  return openRowsHtml;
}

function adjustmentRowHtml(a: AdjEntry, esc: Esc, usd0: AmountFormatter): string {
  return `
            <tr>
              <td style="font-size:10.5px;padding:2px 0;color:#374151;">${esc(a.description)}</td>
              <td style="font-size:10.5px;padding:2px 0;text-align:right;font-weight:600;color:${a.type === "debit" ? "#059669" : "#dc2626"};">
                ${a.type === "debit" ? "+" : "-"}${esc(usd0(a.amount))}
              </td>
              <td style="font-size:10.5px;padding:2px 0 2px 8px;font-weight:600;color:${a.type === "debit" ? "#059669" : "#dc2626"};">
                ${a.type === "debit" ? "Dr" : "Cr"}
              </td>
            </tr>`;
}

export function adjustmentsHtml(
  hasAdj: boolean,
  adjustments: AdjEntry[],
  esc: Esc,
  usd0: AmountFormatter = defaultUsd0
): string {
  return hasAdj
    ? `
      <div style="background:#f9fafb;border-bottom:1px solid #e5e7eb;padding:8px 14px;">
        <div style="font-size:10.5px;font-weight:700;color:#374151;margin-bottom:5px;text-transform:uppercase;letter-spacing:0.05em;">Manual Entries</div>
        <table style="width:100%;border-collapse:collapse;">
          ${adjustments.map((a) => adjustmentRowHtml(a, esc, usd0)).join("")}
        </table>
      </div>`
    : "";
}

export function balanceRowHtml(
  waRows: WaRows,
  hasBalance: boolean,
  esc: Esc,
  usd0: AmountFormatter = defaultUsd0
): string {
  const { hasAdj, displayBal, adjustedBal, adjIsDebit } = waRows;
  const finalBal = hasAdj ? adjustedBal : displayBal;
  const finalLabel = hasAdj ? (adjIsDebit ? "Dr" : "Cr") : "";
  const balRowBg = finalBal > 0 ? "#16a34a" : finalBal < 0 ? "#dc2626" : "#475569";
  return hasBalance
    ? `
      <tr style="background:${balRowBg}">
        <td colspan="9" style="padding:9px 10px;font-size:11px;font-weight:700;color:#ffffff;text-transform:uppercase;letter-spacing:0.06em;border:1px solid rgba(0,0,0,0.15);">Account Balance</td>
        <td style="padding:9px 10px;font-size:14px;font-weight:800;color:#ffffff;text-align:right;border:1px solid rgba(0,0,0,0.15);">
          ${esc(usd0(Math.abs(finalBal)))}
          ${finalLabel ? `<span style="font-size:11px;opacity:0.85;margin-left:4px;">(${esc(finalLabel)})</span>` : ""}
        </td>
        <td style="padding:9px 10px;border:1px solid rgba(0,0,0,0.15);"></td>
      </tr>`
    : "";
}

function compareText(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Transit rows by transporter, then supplier (case-insensitive). */
function sortTransitRows(waTransitRows: TransitRow[]): TransitRow[] {
  return [...waTransitRows].sort((a, b) => {
    const tA = (a.transporter ?? "").toLowerCase(),
      tB = (b.transporter ?? "").toLowerCase();
    if (tA !== tB) return compareText(tA, tB);
    const sA = (a.supplierCode ?? a.supplierName ?? "").toLowerCase();
    const sB = (b.supplierCode ?? b.supplierName ?? "").toLowerCase();
    return compareText(sA, sB);
  });
}

function transitRowHtml(
  r: TransitRow,
  i: number,
  tdTransit: WaRows["tdTransit"],
  esc: Esc,
  usd0: AmountFormatter
): string {
  const bg = i % 2 === 0 ? PRINT.white : PRINT.panel;
  return `<tr style="background:${bg}">
          <td style="${tdTransit("left", true)}">${esc(r.containerNumber)}</td>
          <td style="${tdTransit()}">${esc(r.supplierCode ?? r.supplierName ?? "—")}</td>
          <td style="${tdTransit()}">${esc(r.numberPlate ?? "—")}</td>
          <td style="${tdTransit()}">${esc(fmtD(r.borderDate))}</td>
          <td style="${tdTransit()}">${esc(r.transporter ?? "—")}</td>
          <td style="${tdTransit()}">${esc(r.location ?? "—")}</td>
          <td style="${tdTransit("right", true)}">${esc(usd0(r.dutyFee))}</td>
        </tr>`;
}

export function transitHtml(
  waRows: WaRows,
  transitTransporterFilter: string | null,
  esc: Esc,
  usd0: AmountFormatter = defaultUsd0
): string {
  const { thTransit, tdTransit, waPrepaidRows, waRemainingRows } = waRows;
  let transitHtml = "";
  const waTransitRows = transitTransporterFilter
    ? waRemainingRows.filter((r) => r.transporter === transitTransporterFilter)
    : waRemainingRows;
  if (waTransitRows.length > 0) {
    const transitTotal = waTransitRows.reduce((s: number, r) => s + r.dutyFee, 0);
    let transitRowsHtml = "";
    const sortedWaTransitRows = sortTransitRows(waTransitRows);
    sortedWaTransitRows.forEach((r, i: number) => {
      transitRowsHtml += transitRowHtml(r, i, tdTransit, esc, usd0);
    });
    const transitCols = ["CONTAINER", "SUPPLIER", "PLATE", "BORDER DATE", "TRANSPORTER", "LOCATION", "DUTY"];
    transitHtml = `
        <div style="background:${PRINT.brand};padding:12px 16px;display:flex;align-items:center;justify-content:space-between;margin-top:2px;">
          <span style="font-size:12px;font-weight:700;color:${PRINT.white};text-transform:uppercase;letter-spacing:0.08em;">
            In Transit — ${waTransitRows.length} Container${waTransitRows.length !== 1 ? "s" : ""}${waPrepaidRows.length > 0 ? ` (${waPrepaidRows.length} Prepaid)` : ""}
          </span>
          <span style="font-size:12px;font-weight:700;color:${PRINT.brandTint};letter-spacing:0.04em;">${esc(usd0(transitTotal))} Upcoming Duty</span>
        </div>
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr>${transitCols.map((h) => `<th style="${thTransit()}">${h}</th>`).join("")}</tr></thead>
          <tbody>${transitRowsHtml}</tbody>
        </table>`;
  }
  return transitHtml;
}
