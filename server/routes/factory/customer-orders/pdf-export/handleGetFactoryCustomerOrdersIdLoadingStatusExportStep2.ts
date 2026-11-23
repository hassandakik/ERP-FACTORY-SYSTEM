// Extracted from ./loading-status.ts
import type { handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1 } from "./handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1";

// Build rows: proforma items first, then extra (NOT REQUESTED) items
type LoadRow = {
  articleCode: string;
  productName: string;
  requested: number;
  loaded: number;
  diff: number;
  status: string;
};

export function handleGetFactoryCustomerOrdersIdLoadingStatusExportStep2({
  proformaMap,
  loadedMap,
  productNameMap,
  order,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetFactoryCustomerOrdersIdLoadingStatusExportStep1>>, { done: false }>,
  "proformaMap" | "loadedMap" | "productNameMap" | "order"
>) {
  const rows: LoadRow[] = [];

  // Process proforma items
  for (const [code, pf] of proformaMap) {
    const loaded = loadedMap.get(code)?.count ?? 0;
    const diff = loaded - pf.qty;
    let status = "LOADED";
    if (loaded === 0) status = "NOT LOADED";
    else if (diff > 0) status = "OVERLOADED";
    else if (diff < 0) status = "LESS LOADED";
    rows.push({
      articleCode: code,
      productName: productNameMap.get(code) || pf.productName || code,
      requested: pf.qty,
      loaded,
      diff,
      status,
    });
  }

  // NOT REQUESTED items (loaded but not in proforma)
  for (const [code, ld] of loadedMap) {
    if (!proformaMap.has(code)) {
      rows.push({
        articleCode: code,
        productName: productNameMap.get(code) || ld.name || code,
        requested: 0,
        loaded: ld.count,
        diff: ld.count,
        status: order.proformaIdUsed ? "NOT REQUESTED" : "LOADED",
      });
    }
  }

  // Sort: article code
  rows.sort((a, b) => a.articleCode.localeCompare(b.articleCode));
  return { rows };
}
