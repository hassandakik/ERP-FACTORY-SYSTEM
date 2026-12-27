import { normalizeSearchText } from "@shared/searchNormalization";
import { placeholder } from "./runDaybookChunkQuery";

export function daybookOffloadConditions(): string[] {
  return ["c.company_id = $1", "co.offloaded_at >= $2::date", "co.offloaded_at < ($3::date + INTERVAL '1 day')"];
}

export function pushSearchCondition(voucherConditions: string[], search: string, values: unknown[]): void {
  const param = placeholder(values.push(`%${search}%`));
  const compactParam = placeholder(values.push(`%${normalizeSearchText(search)}%`));
  voucherConditions.push(
    `(
            v.voucher_number ILIKE ${param}
            OR COALESCE(v.description, '') ILIKE ${param}
            OR COALESCE(v.location_name, '') ILIKE ${param}
            OR regexp_replace(lower(COALESCE(v.voucher_number, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE(v.description, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE(v.location_name, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`
  );
}

export function pushVoucherTypeCondition(voucherConditions: string[], voucherType: string, values: unknown[]): void {
  if (!voucherType || voucherType === "all") return;
  if (voucherType === "Stock Transfer" || voucherType === "StockTransfer") {
    voucherConditions.push("v.voucher_type IN ('Stock Transfer', 'StockTransfer', 'Transfer')");
  } else voucherConditions.push(`v.voucher_type = ${placeholder(values.push(voucherType))}`);
}

export function pushStatusCondition(voucherConditions: string[], statusFilter: string): void {
  if (statusFilter === "active") voucherConditions.push("v.optional = false");
  else if (statusFilter === "optional") voucherConditions.push("v.optional = true");
}

export function pushAmountConditions(
  voucherConditions: string[],
  minAmount: number,
  maxAmount: number,
  values: unknown[]
) {
  if (Number.isFinite(minAmount))
    voucherConditions.push(`v.total_amount::numeric >= ${placeholder(values.push(minAmount))}`);
  if (Number.isFinite(maxAmount))
    voucherConditions.push(`v.total_amount::numeric <= ${placeholder(values.push(maxAmount))}`);
}

export const OFFLINE_DAYBOOK_MAX_ROWS = 5_000;
