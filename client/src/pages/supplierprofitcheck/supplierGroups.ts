import type { SupplierOption } from "./useSupplierProfitCheckInputs";

interface SupplierGroup {
  label: string;
  records: SupplierOption[];
}

/** Group only the visible names. Each account keeps its own prices and proformas. */
export function supplierGroups(suppliers: SupplierOption[]) {
  const groups = new Map<string, SupplierGroup>();
  const seen = new Set<number>();
  for (const supplier of suppliers) {
    if (seen.has(supplier.id)) continue;
    seen.add(supplier.id);
    const name = supplier.legalName?.trim() || supplier.legal_name?.trim() || supplier.code?.trim();
    const label = name?.replace(/\s+/g, " ") || "#" + supplier.id;
    const key = label.normalize("NFC").toLowerCase();
    const group = groups.get(key);
    if (group) group.records.push(supplier);
    else groups.set(key, { label, records: [supplier] });
  }
  return Array.from(groups.values());
}
