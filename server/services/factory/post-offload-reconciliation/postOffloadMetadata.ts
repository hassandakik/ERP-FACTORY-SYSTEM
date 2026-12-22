import Decimal from "decimal.js";
import type { ChargeRow, DaybookRow } from "./postOffloadReconciliationReconcileActiveVoucherTypes";

export function parseDecimal(value: string | number | null | undefined, fallback = "0"): Decimal {
  try {
    const parsed = new Decimal(value ?? fallback);
    return parsed.isFinite() ? parsed : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

export function closeEnough(left: Decimal, right: Decimal, tolerance = "0.000001"): boolean {
  return left.minus(right).abs().lte(new Decimal(tolerance));
}

export function metadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function verifyOriginalDaybook(params: {
  row: DaybookRow | null;
  companyId: number;
  containerId: number;
  charge: ChargeRow;
  issues: string[];
}): void {
  const { row, companyId, containerId, charge, issues } = params;
  if (!row) {
    issues.push(`charge ${charge.id}: original daybook entry is missing`);
    return;
  }

  const amount = parseDecimal(charge.amount);
  const fxRate = parseDecimal(charge.fx_rate_to_usd);
  const expectedUsd = amount.times(fxRate);
  const meta = metadata(row.meta_json);

  if (row.company_id !== companyId || row.reference_id !== containerId || row.tx_type !== "OTHER_CHARGE") {
    issues.push(`charge ${charge.id}: original daybook scope or type does not match the charge`);
  }
  if (meta.sourceType !== "POST_OFFLOAD_ADDITIONAL" || Number(meta.chargeId) !== charge.id) {
    issues.push(`charge ${charge.id}: original daybook metadata does not identify the charge`);
  }
  if (!closeEnough(parseDecimal(row.amount_currency), amount, "0.01")) {
    issues.push(`charge ${charge.id}: original daybook transaction amount does not reconcile`);
  }
  if (!closeEnough(parseDecimal(row.fx_rate_to_usd), fxRate, "0.000001")) {
    issues.push(`charge ${charge.id}: original daybook FX rate does not reconcile`);
  }
  if (!closeEnough(parseDecimal(row.amount_usd), expectedUsd, "0.01")) {
    issues.push(`charge ${charge.id}: original daybook USD amount does not reconcile`);
  }
}
