import { sourcePurchaseNarration } from "../intercompanyImportVoucherLines";

/** One legacy container import as posted: separate source Purchase(s), Sales and Journal vouchers. */
export type LegacyImportVoucherSet = {
  purchaseVoucherIds: number[];
  /** Sales, at-cost Journal and any later technical-netting Journal of the same import. */
  hiddenVoucherIds: number[];
  containerNumber: string;
  supplierCode: string;
  destinationName: string;
};

type VoucherItem = { _type: "voucher"; data: { id: number; companyId: number; description?: string | null } };

export function isCompanyVoucherItem(item: unknown, companyId: number): item is VoucherItem {
  if (!item || typeof item !== "object" || !("_type" in item) || item._type !== "voucher" || !("data" in item)) {
    return false;
  }
  const data = item.data as Record<string, unknown> | null;
  return (
    !!data &&
    typeof data.id === "number" &&
    Number.isSafeInteger(data.id) &&
    data.id > 0 && data.id <= 2147483647 &&
    data.companyId === companyId
  );
}

/**
 * Display-only consolidation of legacy container imports: posted vouchers are
 * protected by database guards, so the daybook shows the import as the single
 * Purchase voucher ("container - supplier - destination") and hides the
 * internal Sales/Journal vouchers that net to zero against it.
 */
export function projectLegacyImportVouchers(
  items: unknown[],
  companyId: number,
  sets: readonly LegacyImportVoucherSet[]
): unknown[] {
  if (!sets.length) return items;
  const hidden = new Set<number>();
  const narration = new Map<number, string>();
  for (const set of sets) {
    if (!set.purchaseVoucherIds.length) continue;
    for (const id of set.hiddenVoucherIds) hidden.add(id);
    const text = sourcePurchaseNarration(set.containerNumber, set.supplierCode, set.destinationName);
    for (const id of set.purchaseVoucherIds) narration.set(id, text);
  }
  const output: unknown[] = [];
  for (const item of items) {
    if (!isCompanyVoucherItem(item, companyId)) {
      output.push(item);
      continue;
    }
    if (hidden.has(item.data.id)) continue;
    const text = narration.get(item.data.id);
    output.push(text ? { ...item, data: { ...item.data, description: text } } : item);
  }
  return output;
}