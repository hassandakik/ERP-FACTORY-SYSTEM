// Extracted from ./agentCardWaSend.ts
import { PRINT } from "@shared/printStyles";
import type { AgentDutySummary, ApiAllocatedRow, ApiAllocStatus } from "./types";
import type { loadAgentCardWaContext } from "./loadAgentCardWaContext";

export interface AdjEntry {
  id: number;
  description: string;
  amount: number;
  type: string;
}

/** The ledger balance after the manual entries, as the card on screen shows it. */
const balanceAfterEntries = (ledgerBalance: number | null, netAdj: number, whenUnknown: number) =>
  ledgerBalance === null ? whenUnknown : ledgerBalance - netAdj;

export function buildAgentCardWaRows(
  {
    openAndPartial,
    ledgerBalance,
    hasBalance,
    activePreviewRows,
    cbAllOpenPartial,
  }: Pick<
    ReturnType<typeof loadAgentCardWaContext>,
    "openAndPartial" | "ledgerBalance" | "hasBalance" | "activePreviewRows" | "cbAllOpenPartial"
  >,
  adjustments: AdjEntry[],
  dbPrepaidIds: number[],
  agent: AgentDutySummary
) {
  const thOpen = (bg = PRINT.brand) =>
    `padding:6px 8px;font-size:10.5px;font-weight:700;text-align:center;letter-spacing:0.04em;` +
    `background:${bg};color:#f1f5f9;border:1px solid rgba(0,0,0,0.2);white-space:nowrap;text-transform:uppercase;`;
  const tdOpen = (align = "left", bold = false, color = "#111827") =>
    `font-size:10.5px;padding:5px 8px;text-align:${align};color:${color};` +
    `font-weight:${bold ? "700" : "400"};border:1px solid #e5e7eb;white-space:nowrap;`;
  const thTransit = (bg = PRINT.brandMid) =>
    `padding:7px 10px;font-size:11px;font-weight:700;text-align:center;letter-spacing:0.04em;` +
    `background:${bg};color:#f8fafc;border:1px solid rgba(0,0,0,0.2);white-space:nowrap;text-transform:uppercase;`;
  const tdTransit = (align = "left", bold = false, color = "#1e293b") =>
    `font-size:11px;padding:6px 10px;text-align:${align};color:${color};` +
    `font-weight:${bold ? "700" : "400"};border:1px solid #e2e8f0;white-space:nowrap;`;

  const netAdj = adjustments.reduce((s, a) => s + (a.type === "debit" ? a.amount : -a.amount), 0);
  const hasAdj = adjustments.length > 0;
  const waOpenSum = openAndPartial.reduce((s, r) => s + r.remainingAmount, 0);
  const displayBal = ledgerBalance ?? waOpenSum;
  const adjustedBal = balanceAfterEntries(ledgerBalance, netAdj, displayBal);
  const adjIsDebit = adjustedBal >= 0;
  const isReconciledWa = hasAdj && hasBalance && Math.abs(adjustedBal) <= 0.01;

  const waPrepaidSet = new Set<number>(dbPrepaidIds);
  const waPrepaidRows = activePreviewRows.filter((r) => waPrepaidSet.has(r.id));
  const waRemainingRows = activePreviewRows.filter((r) => !waPrepaidSet.has(r.id));
  const designatedPrepaidSum = waPrepaidRows.reduce((s: number, r) => s + Number(r.dutyFee ?? 0), 0);
  const waPrepaidBudget = Math.max(0, balanceAfterEntries(ledgerBalance, netAdj, 0));
  const minOpenRem =
    cbAllOpenPartial.length > 0
      ? Math.min(...cbAllOpenPartial.map((r) => r.remainingAmount).filter((a) => a > 0.01))
      : Infinity;
  const allBudgetDesignated =
    designatedPrepaidSum > 0 &&
    waPrepaidBudget > 0 &&
    (designatedPrepaidSum >= waPrepaidBudget - 0.01 ||
      waPrepaidBudget - designatedPrepaidSum <= (isFinite(minOpenRem) ? minOpenRem : 0) ||
      Math.abs(designatedPrepaidSum + netAdj - waPrepaidBudget) <= 1.0);
  const enhancedRem = allBudgetDesignated ? (agent.offloadedDutyTotal ?? 0) * 2 + 1 : designatedPrepaidSum; // openAndPartial already has the payments' remainder taken off
  let _waEnhRem = enhancedRem;
  const enhancedAllocated = openAndPartial.map((row: ApiAllocatedRow) => {
    const needed = row.remainingAmount;
    if (needed <= 0) return { ...row, allocationStatus: "Cleared" as ApiAllocStatus };
    if (_waEnhRem >= needed) {
      _waEnhRem -= needed;
      return {
        ...row,
        clearedAmount: row.dutyFee,
        remainingAmount: 0,
        allocationStatus: "Cleared" as ApiAllocStatus,
      };
    } else if (_waEnhRem > 0) {
      const extra = _waEnhRem;
      _waEnhRem = 0;
      return {
        ...row,
        clearedAmount: row.clearedAmount + extra,
        remainingAmount: row.remainingAmount - extra,
        allocationStatus: "Partially Cleared" as ApiAllocStatus,
      };
    }
    return row;
  });
  const enhancedCoveredIds = new Set(
    enhancedAllocated.filter((r: ApiAllocatedRow) => r.clearedAmount >= r.dutyFee).map((r: ApiAllocatedRow) => r.id)
  );
  const waVisibleOpenPartial = openAndPartial.filter((r: ApiAllocatedRow) => !enhancedCoveredIds.has(r.id));
  return {
    thOpen,
    tdOpen,
    thTransit,
    tdTransit,
    hasAdj,
    displayBal,
    adjustedBal,
    adjIsDebit,
    isReconciledWa,
    waPrepaidRows,
    waRemainingRows,
    waVisibleOpenPartial,
  };
}
