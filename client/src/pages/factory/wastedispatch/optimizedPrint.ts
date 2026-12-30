import { reportPrintCss } from "@shared/printStyles";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { formatUsdTrimmed } from "@/lib/moneyDisplay";
import { formatFixed } from "@/lib/format";
import type { HistoryBale, PrintDispatch } from "./optimizedTypes";

import { printDocument } from "@/lib/printDocument";
import { escapeHtml } from "@shared/escapeHtml";

/** All monetary cells share the screen's selected-currency formatter. */
export function buildDispatchPrintHtml(
  dispatch: PrintDispatch,
  bales: HistoryBale[],
  formatAmount: (amount: number) => string = formatUsdTrimmed
): string {
  const totalWeight = bales.reduce((sum, bale) => sum + Number(bale.weightKg || 0), 0);
  const totalCost = bales.reduce((sum, bale) => sum + Number(bale.totalCost || 0), 0);
  const rows = bales
    .map(
      (bale) => `<tr>
        <td>${escapeHtml(bale.referenceNumber)}</td>
        <td>${escapeHtml(bale.productName)}</td>
        <td class="num">${formatFixed(Number(bale.weightKg || 0), 1)}</td>
        <td class="num">${escapeHtml(formatAmount(Number(bale.totalCost || 0)))}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html><html><head><title>${factoryLoadingText("factory-loading.wasteDisposalRecord")} — ${escapeHtml(dispatch.dispatchNumber)}</title>
    <style>${reportPrintCss()}</style></head><body>
    <h1>${factoryLoadingText("factory-loading.wasteDisposalRecord")}</h1>
    <div class="subtitle">${escapeHtml(factoryLoadingText("factory-loading.wasteDispatchLine", { number: dispatch.dispatchNumber, date: dispatch.dispatchDate }))}</div>
    ${dispatch.notes ? `<div class="muted">${escapeHtml(factoryLoadingText("factory-loading.wasteNote", { note: dispatch.notes }))}</div>` : ""}
    <table><thead><tr><th>${factoryLoadingText("factory-loading.wasteReference")}</th><th>${factoryLoadingText("factory-loading.wasteProduct")}</th><th class="num">${factoryLoadingText("factory-loading.wasteWeight")}</th><th class="num">${factoryLoadingText("factory-loading.wasteCost")}</th></tr></thead>
    <tbody>${rows}</tbody><tfoot><tr class="total"><td colspan="2">${factoryLoadingText("factory-loading.wasteTotalBales", { count: bales.length })}</td><td class="num">${formatFixed(totalWeight, 1)}</td><td class="num">${escapeHtml(formatAmount(totalCost))}</td></tr></tfoot></table>
    </body></html>`;
}

export function printDispatchDocument(
  dispatch: PrintDispatch,
  bales: HistoryBale[],
  formatAmount: (amount: number) => string = formatUsdTrimmed
) {
  printDocument(buildDispatchPrintHtml(dispatch, bales, formatAmount), { closeAfterPrint: true });
}
