// Extracted from ./goldenCoastPhase11MonthlyClose.ts
import Decimal from "decimal.js";
import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";

const MONTH_PATTERN = /^\d{4}-\d{2}$/;

export class GoldenCoastPhase11CloseError extends Error {
  constructor(
    message: string,
    readonly code: string = "GC_PHASE11_INPUT_INVALID"
  ) {
    super(releaseDebtEnglish(message));
    this.name = "GoldenCoastPhase11CloseError";
  }
}

export interface GoldenCoastPhase11CloseInput {
  companyId: number;
  periodMonth: string;
  clientRequestId: string;
  reference: string | null;
}

export interface GoldenCoastPhase11ClosePlan extends GoldenCoastPhase11CloseInput {
  periodStart: string;
  periodEnd: string;
  totalRevenueUsd: string;
  totalCogsUsd: string;
  totalSharedChargesUsd: string;
  /** Developer-approved difference, booked to an auditable suspense ledger in the close Journal. */
  manualAdjustmentUsd: string;
  netProfitLossUsd: string;
  freshStartShareUsd: string;
  hassanShareUsd: string;
}

function decimal(value: unknown, field: string): Decimal {
  try {
    const parsed = new Decimal(String(value ?? ""));
    if (!parsed.isFinite()) throw new Error("not finite");
    return parsed;
  } catch {
    throw new GoldenCoastPhase11CloseError(`${field} must be a finite number`);
  }
}

export function money(value: Decimal): string {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function signedMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (parsed.decimalPlaces() > 2) throw new GoldenCoastPhase11CloseError(`${field} supports at most 2 decimal places`);
  return parsed;
}

export function parseMonth(value: unknown): { periodMonth: string; periodStart: string; periodEnd: string } {
  const periodMonth = typeof value === "string" ? value.trim() : "";
  if (!MONTH_PATTERN.test(periodMonth)) throw new GoldenCoastPhase11CloseError("periodMonth must use YYYY-MM");
  const [year, month] = periodMonth.split("-").map(Number);
  if (month < 1 || month > 12) throw new GoldenCoastPhase11CloseError("periodMonth must be a real calendar month");
  const periodStart = `${periodMonth}-01`;
  const end = new Date(Date.UTC(year, month, 0));
  const periodEnd = `${periodMonth}-${String(end.getUTCDate()).padStart(2, "0")}`;
  return { periodMonth, periodStart, periodEnd };
}

export function planGoldenCoastPhase11MonthlyClose(input: {
  close: GoldenCoastPhase11CloseInput;
  totalRevenueUsd: string | number;
  totalCogsUsd: string | number;
  totalSharedChargesUsd: string | number;
  manualAdjustmentUsd?: string | number;
}): GoldenCoastPhase11ClosePlan {
  const { periodStart, periodEnd } = parseMonth(input.close.periodMonth);
  const revenue = signedMoney(input.totalRevenueUsd, "totalRevenueUsd");
  const cogs = signedMoney(input.totalCogsUsd, "totalCogsUsd");
  const shared = signedMoney(input.totalSharedChargesUsd, "totalSharedChargesUsd");
  const manualAdjustment = signedMoney(input.manualAdjustmentUsd ?? "0", "manualAdjustmentUsd");
  if (revenue.isZero() && cogs.isZero() && shared.isZero()) {
    throw new GoldenCoastPhase11CloseError(
      "The selected month has no closeable Golden Coast activity",
      "GC_PHASE11_NOTHING_TO_CLOSE"
    );
  }
  const net = revenue.minus(cogs).minus(shared).plus(manualAdjustment);
  const fresh = net.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const hassan = net.minus(fresh);
  return {
    ...input.close,
    periodStart,
    periodEnd,
    totalRevenueUsd: money(revenue),
    totalCogsUsd: money(cogs),
    totalSharedChargesUsd: money(shared),
    manualAdjustmentUsd: money(manualAdjustment),
    netProfitLossUsd: money(net),
    freshStartShareUsd: money(fresh),
    hassanShareUsd: money(hassan),
  };
}
