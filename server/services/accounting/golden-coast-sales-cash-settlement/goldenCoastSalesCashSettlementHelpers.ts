// Extracted from ./goldenCoastSalesCashSettlement.ts
import Decimal from "decimal.js";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import {
  gcSalesCashPayableAfterPayment,
  gcSalesCashPayableBalance,
  gcSalesCashSettleablePayable,
} from "../golden-coast/goldenCoastSalesCashPayable";

const MONEY_SCALE = 2;

export type GoldenCoastPhase10ErrorCode =
  | "GC_PHASE10_INPUT_INVALID"
  | "GC_PHASE10_PRE_CUTOVER_DATE"
  | "GC_PHASE10_SETTLEMENT_EXCEEDS_BALANCE"
  | "GC_PHASE10_BALANCE_INVALID";

export class GoldenCoastPhase10SettlementError extends Error {
  readonly code: GoldenCoastPhase10ErrorCode;

  constructor(message: string, code: GoldenCoastPhase10ErrorCode = "GC_PHASE10_INPUT_INVALID") {
    super(releaseDebtEnglish(message));
    this.name = "GoldenCoastPhase10SettlementError";
    this.code = code;
  }
}

export interface GoldenCoastPhase10CashAccount {
  kind: "ledger" | "bank";
  id: number;
}

export interface GoldenCoastPhase10SettlementInput {
  companyId: number;
  settlementDate: string;
  /** Amount applied against the payable. The payable falls by this in full. */
  amountUsd: string;
  /**
   * Bank or transfer fee paid on top of the settlement. It is an expense, never
   * a reduction of what Fresh Start is owed, so it leaves the paying account
   * alongside `amountUsd` and lands in Shared Charges.
   */
  transferFeeUsd: string;
  clientRequestId: string;
  paymentAccount: GoldenCoastPhase10CashAccount;
  reference: string | null;
}

export interface GoldenCoastPhase10SettlementPlan extends GoldenCoastPhase10SettlementInput {
  gcSalesCashDebitBalanceBeforeUsd: string;
  gcSalesCashDebitBalanceAfterUsd: string;
  /** Outstanding payable (credit-normal) before this payment. */
  gcSalesCashPayableBeforeUsd: string;
  /** Outstanding payable after this payment is posted. */
  gcSalesCashPayableAfterUsd: string;
  /** Total leaving the paying cash/bank account: settlement plus fee. */
  cashOutflowUsd: string;
}

function decimal(value: unknown, field: string): Decimal {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new GoldenCoastPhase10SettlementError(`${field} must be a number or numeric string`);
  }
  try {
    const parsed = new Decimal(value);
    if (!parsed.isFinite()) throw new Error("not finite");
    return parsed;
  } catch {
    throw new GoldenCoastPhase10SettlementError(`${field} must be a finite number`);
  }
}

export function money(value: Decimal): string {
  return value.toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP).toFixed(MONEY_SCALE);
}

export function positiveMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (!parsed.greaterThan(0)) {
    throw new GoldenCoastPhase10SettlementError(`${field} must be greater than zero`);
  }
  if (parsed.decimalPlaces() > MONEY_SCALE) {
    throw new GoldenCoastPhase10SettlementError(`${field} supports at most ${MONEY_SCALE} decimal places`);
  }
  return parsed;
}

export function nonNegativeMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (parsed.lessThan(0)) {
    throw new GoldenCoastPhase10SettlementError(`${field} cannot be negative`);
  }
  if (parsed.decimalPlaces() > MONEY_SCALE) {
    throw new GoldenCoastPhase10SettlementError(`${field} supports at most ${MONEY_SCALE} decimal places`);
  }
  return parsed;
}

function balanceMoney(value: unknown, field: string): Decimal {
  const parsed = decimal(value, field);
  if (parsed.decimalPlaces() > 6) {
    throw new GoldenCoastPhase10SettlementError(`${field} has unsupported precision`, "GC_PHASE10_BALANCE_INVALID");
  }
  return parsed;
}

/**
 * GC Sales Cash is credit-normal here: a negative Dr-minus-Cr balance is the
 * amount still payable to Fresh Start. A payment moves the signed balance
 * toward zero by debiting GC Sales Cash. It may be partial, but never clears
 * more than the outstanding payable, and a transfer fee never widens that cap.
 */
export function planGoldenCoastPhase10Settlement(input: {
  settlement: GoldenCoastPhase10SettlementInput;
  gcSalesCashDebitBalanceUsd: string | number;
}): GoldenCoastPhase10SettlementPlan {
  const amount = positiveMoney(input.settlement.amountUsd, "amountUsd");
  const balance = balanceMoney(input.gcSalesCashDebitBalanceUsd, "gcSalesCashDebitBalanceUsd");
  const payable = new Decimal(gcSalesCashSettleablePayable(gcSalesCashPayableBalance(balance.toFixed())));
  if (amount.greaterThan(payable)) {
    throw new GoldenCoastPhase10SettlementError(
      `Payment ${money(amount)} exceeds the current GC Sales Cash payable ${money(payable)}`,
      "GC_PHASE10_SETTLEMENT_EXCEEDS_BALANCE"
    );
  }
  const fee = nonNegativeMoney(input.settlement.transferFeeUsd, "transferFeeUsd");
  return {
    ...input.settlement,
    gcSalesCashDebitBalanceBeforeUsd: money(balance),
    // Only the settlement moves the ledger; the fee funds Shared Charges.
    gcSalesCashDebitBalanceAfterUsd: money(balance.plus(amount)),
    gcSalesCashPayableBeforeUsd: money(payable),
    gcSalesCashPayableAfterUsd: gcSalesCashPayableAfterPayment(payable.toFixed(), amount.toFixed()),
    cashOutflowUsd: money(amount.plus(fee)),
  };
}
