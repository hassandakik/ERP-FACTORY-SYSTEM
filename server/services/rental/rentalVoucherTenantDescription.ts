import { companyHasRule } from "../company-rules/companyRuleRegistry";

/** Append a contract's tenant name without changing the original voucher accounting. */
export function appendRentalTenantName(narration: string | null, tenantName: string | null | undefined): string | null {
  const name = tenantName?.trim();
  if (!name) return narration;
  const current = narration?.trim() ?? "";
  if (current.toLocaleLowerCase().includes(`tenant: ${name}`.toLocaleLowerCase())) {
    return narration;
  }
  return current ? `${current} - Tenant: ${name}` : `Tenant: ${name}`;
}

/** Replace only the warehouse label in a recognized rental-generated narration. */
export function replaceRentalWarehouseLabel(
  narration: string | null,
  locationGroup: string | null | undefined,
  unitNumber: string | null | undefined
): string | null {
  const location = locationGroup?.trim();
  const unit = unitNumber?.trim();
  if (!narration || !location || !unit) return narration;
  return narration.replace(
    /^(Rent (?:paid|received) - |Rent collected by .+? - |Guarantee (?:deposit|moved to cash|refund|received|released) - )([^/\r\n]+\/[^\r\n]+?)(?= - |$)/i,
    (_match, prefix: string) => prefix + location + "/" + unit
  );
}

/**
 * These five old Properties intercompany journals have no direct payment link.
 * The paired source receipts and property payment contract IDs were verified
 * against production. Match both immutable voucher identifiers, never labels.
 */
const historicalIntercompanyContracts = new Map<number, readonly [string, number]>([
  [8573, ["RENT-IC-P-1780397015368-zms1p-8", 8]],
  [8576, ["RENT-IC-P-1780397207285-8wtjn-7", 7]],
  [8579, ["RENT-IC-P-1780397216008-5zr0x-29", 29]],
  [8582, ["RENT-IC-P-1780397235942-92quo-30", 30]],
  [8585, ["RENT-IC-P-1780397368580-ia8nl-2", 2]],
]);

export function rentalHistoricalContractId(
  companyId: number,
  voucherId: number,
  voucherNumber: string
): number | undefined {
  if (!companyHasRule(companyId, "properties_rent_history")) return undefined;
  const match = historicalIntercompanyContracts.get(voucherId);
  return match?.[0] === voucherNumber ? match[1] : undefined;
}

export function rentalGuaranteeContractId(voucherNumber: string): number | undefined {
  const match = /^GUAR(?:-(?:CASH|RENT|REFUND))?-\d+(?:-[a-zA-Z0-9]+)?-(\d+)$/.exec(voucherNumber);
  return match ? Number(match[1]) : undefined;
}
