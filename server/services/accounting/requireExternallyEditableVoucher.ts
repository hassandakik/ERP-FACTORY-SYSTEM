// Extracted from ./voucherCorrectionHelpers.ts
import { isTrackedRetailPosVoucherTx } from "../retail/retailSackPosVoucherGuard";
import type { Voucher } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import {
  isIntercompanyPairedVoucher,
  INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE,
  isRetailSackVoucher,
  RETAIL_SACK_VOUCHER_LOCK_MESSAGE,
} from "../../lib/migratedVoucherGuard";
import { isClosedPosCorrectionVoucher, CLOSED_POS_CORRECTION_IMMUTABLE } from "./closedPosCorrectionProtection";
import { isDispatchFinancialVoucherTx } from "../factory/dispatchTripFinancialGuards";
import {
  isFxAgentSettlementVoucherTx,
  FX_AGENT_VOUCHER_LOCKED,
  FX_AGENT_VOUCHER_LOCKED_MESSAGE,
} from "./shared/fxAgentVoucherLock";

/** A refusal of the correction policy, with a stable code for the UI. */
export class VoucherCorrectionError extends HttpError {
  constructor(
    statusCode: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {}
  ) {
    super(statusCode, message);
    this.name = "VoucherCorrectionError";
  }

  body(): Record<string, unknown> {
    return { code: this.code, message: this.message, ...this.details };
  }
}

export async function requireExternallyEditableVoucher(tx: DbTransaction, voucher: Voucher, voucherId: number) {
  if (voucher.sourceModule === "ERP_MANAGEMENT_REVERSAL")
    throw new VoucherCorrectionError(
      409,
      "MANAGEMENT_REVERSAL_IMMUTABLE",
      "Edit the linked replacement voucher instead."
    );
  if (isClosedPosCorrectionVoucher(voucher))
    throw new VoucherCorrectionError(409, "CLOSED_POS_CORRECTION_IMMUTABLE", CLOSED_POS_CORRECTION_IMMUTABLE, {
      voucherId,
    });
  if (isRetailSackVoucher(voucher) || (await isTrackedRetailPosVoucherTx(tx, voucher.companyId, voucher))) {
    throw new VoucherCorrectionError(409, "RETAIL_SACK_VOUCHER_LOCKED", RETAIL_SACK_VOUCHER_LOCK_MESSAGE, {
      voucherId,
    });
  }
  if (isIntercompanyPairedVoucher(voucher)) {
    throw new VoucherCorrectionError(409, "IC_VOUCHER_IMMUTABLE", INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE, {
      voucherId,
    });
  }
  if (await isDispatchFinancialVoucherTx(tx, voucher.companyId, voucherId)) {
    throw new VoucherCorrectionError(
      409,
      "DISPATCH_TRIP_VOUCHER_LOCKED",
      "This voucher belongs to a finalized Factory truck. Correct it through the Dispatch Management financial reversal workflow.",
      { voucherId }
    );
  }
  if (await isFxAgentSettlementVoucherTx(tx, voucher.companyId, [voucherId])) {
    throw new VoucherCorrectionError(409, FX_AGENT_VOUCHER_LOCKED, FX_AGENT_VOUCHER_LOCKED_MESSAGE, { voucherId });
  }
}
