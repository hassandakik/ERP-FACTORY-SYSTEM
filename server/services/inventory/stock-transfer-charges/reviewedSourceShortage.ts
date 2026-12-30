import type { ChargeTransition, getOrderItems } from "./chargeLifecycleOrder";
import { stockChargeConflict } from "../stockTransferChargeLifecycleState";

type Lines = Awaited<ReturnType<typeof getOrderItems>>;
type Charges = ChargeTransition["charges"];

function chargeKey(rows: Charges) {
  return JSON.stringify(rows.map(c => [c.description, c.debitAccountId, c.creditAccountId,
    c.currency, c.amount, c.fxRateToUsd, c.amountUsd]));
}

// One reviewed draft only. Item 61494 belongs to the persisted Dec 29 line set;
// replacing the draft recreates the lines. The client must also match every quantity.
export function reviewedSource(change: ChargeTransition, rows: Lines) {
  const { input, order: { voucher, transfer }, charges, previous } = change;
  const approval = input.sourceApproval;
  if (!approval) return undefined;
  const lines = rows.map(r => `${r.sourceLocationId}:${r.stockItemId}:${Number(r.quantity)}`).sort().join("|");
  if (input.companyId !== 1 || voucher.id !== 24461 || voucher.voucherNumber !== "ST-1-2026-000048" ||
      voucher.voucherDate !== "2026-12-29" || input.action !== "finalize" || input.dateChange ||
      input.clearDraftCharges || previous.status !== "draft" || !voucher.optional || transfer.inventoryApplied ||
      approval.source !== 135 || approval.destination !== transfer.destinationLocationId || approval.lines !== lines ||
      rows.length !== 76 || !rows.some(r => r.id === 61494) ||
      rows.reduce((sum, r) => sum + Number(r.quantity), 0) !== 377 ||
      chargeKey(charges) !== chargeKey(previous.charges) ||
      charges.map(c => c.amountUsd).sort().join(",") !== "49.00,950.00") {
    throw stockChargeConflict("The reviewed order or charges changed. Refresh and verify before posting.");
  }
  return approval.source;
}
