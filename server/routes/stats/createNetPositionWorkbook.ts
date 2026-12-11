import { populateNetPositionWorkbook, type PositionExportLayoutNode } from "@shared/netPositionWorkbook";
import type { computeNetPositionFigures } from "./computeNetPositionFigures";

type Figures = Extract<Awaited<ReturnType<typeof computeNetPositionFigures>>, { done: false }>;

export async function createNetPositionWorkbook(
  {
    forUsTotal,
    onUsTotal,
    equityContribution,
    companyName,
    forUsAccounts,
    fromDate,
    toDate,
    onUsAccounts,
    parties,
    periodMovement = false,
  }: Pick<
    Figures,
    | "forUsTotal"
    | "onUsTotal"
    | "equityContribution"
    | "companyName"
    | "forUsAccounts"
    | "fromDate"
    | "toDate"
    | "onUsAccounts"
    | "parties"
  > & Partial<Pick<Figures, "periodMovement">>,
  layout: readonly PositionExportLayoutNode[] = [],
  notes: string[] = []
) {
  const ExcelJS = (await import("exceljs")).default;
  // Keep every account row (including signed contra-assets). Do not splice or
  // collapse the accounting source just to change workbook presentation.
  const periodLabel = periodMovement ? `Change during ${fromDate} — ${toDate}` : toDate ? "Balances as of " + toDate : "Current balances";
  return populateNetPositionWorkbook(new ExcelJS.Workbook(), {
    companyName,
    periodLabel,
    forUs: forUsAccounts,
    onUs: onUsAccounts,
    forUsTotal,
    onUsTotal,
    equityContribution,
    layout,
    notes: fromDate && !periodMovement ? [...notes, "This server export is cumulative as of its end date, not a period movement."] : notes,
    notInLedger: parties.notInLedger.lines,
  });
}
