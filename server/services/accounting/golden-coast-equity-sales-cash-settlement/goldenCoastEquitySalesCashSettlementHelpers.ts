// Extracted from ./goldenCoastEquitySalesCashSettlement.ts
import Decimal from "decimal.js";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { gcSalesCashPayableAfterPayment } from "../golden-coast/goldenCoastSalesCashPayable";

export const GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION = "SETTLE SALES CASH FROM EQUITY";

const MONEY_SCALE = 2;

export type GoldenCoastEquitySalesCashErrorCode =
  | "GC_EQUITY_SALES_CASH_INPUT_INVALID"
  | "GC_EQUITY_SALES_CASH_PRE_CUTOVER_DATE"
  | "GC_EQUITY_SALES_CASH_EXCEEDS_PAYABLE"
  | "GC_EQUITY_SALES_CASH_EXCEEDS_EQUITY"
  | "GC_EQUITY_SALES_CASH_BALANCE_INVALID";

export class GoldenCoastEquitySalesCashError extends Error {
  readonly code: GoldenCoastEquitySalesCashErrorCode;

  constructor(message: string, code: GoldenCoastEquitySalesCashErrorCode = "GC_EQUITY_SALES_CASH_INPUT_INVALID") {
    super(releaseDebtEnglish(message));
    this.name = "GoldenCoastEquitySalesCashError";
    this.code = code;
  }
}

export interface GoldenCoastEquitySalesCashInput {
  companyId: number;
  settlementDate: string;
  amountUsd: string;
  clientRequestId: string;
  reference: string | null;
  reason: string;
  confirmation: typeof GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION;
}

export interface GoldenCoastEquitySalesCashPlan extends GoldenCoastEquitySalesCashInput {
  gcSalesCashPayableBeforeUsd: string;
  gcSalesCashPayableAfterUsd: string;
  hassanEquityBeforeUsd: string;
  hassanEquityAfterUsd: string;
  /** The balancing credit: both debits land on Fresh Start FZ Equity. */
  freshStartEquityCreditUsd: string;
}

function decimal(value: unknown, field: string): Decimal {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new GoldenCoastEquitySalesCashError(`${field} must be a number or numeric string`);
  }
  try {
    const parsed = new Decimal(value);
    if (!parsed.isFinite()) throw new Error("not finite");
    return parsed;
  } catch {
    throw new GoldenCoastEquitySalesCashError(`${field} must be a finite number`);
  }
}

export function money(value: Decimal): string {
  return value.toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP).toFixed(MONEY_SCALE);
}

export function positiveMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (!parsed.greaterThan(0)) {
    throw new GoldenCoastEquitySalesCashError(`${field} must be greater than zero`);
  }
  if (parsed.decimalPlaces() > MONEY_SCALE) {
    throw new GoldenCoastEquitySalesCashError(`${field} supports at most ${MONEY_SCALE} decimal places`);
  }
  return parsed;
}

export function balanceMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (parsed.decimalPlaces() > 6) {
    throw new GoldenCoastEquitySalesCashError(
      `${field} has unsupported precision`,
      "GC_EQUITY_SALES_CASH_BALANCE_INVALID"
    );
  }
  return parsed;
}

/**
 * Two independent ceilings apply, because two credit-normal balances are being
 * drawn down at once: the settlement can never clear more than Fresh Start is
 * actually owed, and it can never push Hassan's capital negative.
 *
 * Both inputs are already credit-normal (credits minus debits) — callers
 * convert the raw signed GC Sales Cash ledger figure through
 * `gcSalesCashPayableBalance` before getting here.
 */
export function planGoldenCoastEquitySalesCashSettlement(input: {
  settlement: GoldenCoastEquitySalesCashInput;
  gcSalesCashPayableUsd: string | number;
  hassanEquityCreditBalanceUsd: string | number;
}): GoldenCoastEquitySalesCashPlan {
  const amount = positiveMoney(input.settlement.amountUsd, "amountUsd");
  const payable = balanceMoney(input.gcSalesCashPayableUsd, "gcSalesCashPayableUsd");
  const equity = balanceMoney(input.hassanEquityCreditBalanceUsd, "hassanEquityCreditBalanceUsd");

  if (amount.greaterThan(payable)) {
    throw new GoldenCoastEquitySalesCashError(
      `Settlement ${money(amount)} exceeds the current GC Sales Cash payable ${money(Decimal.max(payable, 0))}`,
      "GC_EQUITY_SALES_CASH_EXCEEDS_PAYABLE"
    );
  }
  if (equity.lessThan(0)) {
    throw new GoldenCoastEquitySalesCashError(
      "Hassan Dakik Equity carries a debit balance; reconcile the account before settling from it",
      "GC_EQUITY_SALES_CASH_BALANCE_INVALID"
    );
  }
  if (amount.greaterThan(equity)) {
    throw new GoldenCoastEquitySalesCashError(
      `Settlement ${money(amount)} exceeds the available Hassan Dakik Equity balance ${money(equity)}`,
      "GC_EQUITY_SALES_CASH_EXCEEDS_EQUITY"
    );
  }

  return {
    ...input.settlement,
    gcSalesCashPayableBeforeUsd: money(payable),
    gcSalesCashPayableAfterUsd: gcSalesCashPayableAfterPayment(payable.toFixed(), amount.toFixed()),
    hassanEquityBeforeUsd: money(equity),
    hassanEquityAfterUsd: money(equity.minus(amount)),
    freshStartEquityCreditUsd: money(amount.times(2)),
  };
}
