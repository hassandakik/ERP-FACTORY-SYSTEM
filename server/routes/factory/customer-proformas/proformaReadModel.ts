import { maskReportFields } from "../../../services/security/factoryReportFieldPolicy";
import { normalizeLoadingArticleCode } from "../../../services/factory/customer-orders/bale-scanning/proformaScanPolicy";

/** Row shape returned by the raw `customer_proformas` queries. */
export type ProformaRow = {
  id: number;
  company_id: number;
  customer_id: number;
  name: string | null;
  destination: string | null;
  is_active: boolean | null;
  deleted_at: string | Date | null;
  created_at: string | Date | null;
  updated_at: string | Date | null;
};

/** A proforma header row in the UI contract. */
export function proformaFromRow(r: ProformaRow) {
  return {
    id: r.id,
    companyId: r.company_id,
    customerId: r.customer_id,
    name: r.name ?? "",
    destination: r.destination ?? null,
    isActive: r.is_active ?? false,
    deletedAt: r.deleted_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? r.created_at,
  };
}

/** Lines with their catalogue bale weight and, when the catalogue has one, its product name. */
export function withCatalogueDetails<L extends { articleCode: string; productName: string }>(
  lines: L[],
  baleProds: { articleCode: string | null; weightPerBaleKg: string | null; name: string | null }[]
) {
  const weightMap = new Map<string, string>();
  const nameMap = new Map<string, string>();
  baleProds.forEach((p) => {
    if (p.articleCode) {
      weightMap.set(p.articleCode, p.weightPerBaleKg || "0");
      if (p.name) nameMap.set(p.articleCode, p.name);
    }
  });
  return lines.map((l) => ({
    ...l,
    weightPerBaleKg: weightMap.get(l.articleCode) || "0",
    productName: nameMap.get(l.articleCode) || l.productName,
  }));
}

/** Hides a proforma line's production cost and its selling prices from readers not allowed to see them. */
export function maskProformaLine<T extends object>(line: T, visibility: { costs: boolean; documents: boolean }) {
  return maskReportFields(maskReportFields(line, visibility.costs, ["productionPricePerBale"]), visibility.documents, [
    "pricePerBale",
    "pricePerKg",
  ]);
}

/**
 * Display name per normalized article code: the catalogue name when the
 * product has one, else the line's own name; the first line of a code wins.
 */
export function proformaProductNames(
  sourceLines: { articleCode: string; productName: string | null }[],
  catalogueProducts: { articleCode: string | null; name: string | null }[]
): Map<string, string> {
  const catalogueNames = new Map<string, string>();
  for (const product of catalogueProducts) {
    if (product.articleCode && product.name) catalogueNames.set(product.articleCode, product.name);
  }
  const productNames = new Map<string, string>();
  for (const line of sourceLines) {
    const normalized = normalizeLoadingArticleCode(line.articleCode);
    const name = String(catalogueNames.get(line.articleCode) || line.productName || "").trim();
    if (normalized && name && !productNames.has(normalized)) productNames.set(normalized, name);
  }
  return productNames;
}
