// Extracted from ./FactoryLocationInventoryProductTable.tsx
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { useMemo } from "react";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { factoryOwnedInventoryFields, useFactoryOwnedInventoryHeaders } from "./ownedInventoryHeaderFilters";
import { createFactoryLocationProductMetrics } from "./productMetrics";
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import type { createFactoryLocationProductRenderers } from "./FactoryLocationInventoryProductRenderers";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export type Metrics = ReturnType<typeof createFactoryLocationProductMetrics>;
export type Renderers = ReturnType<typeof createFactoryLocationProductRenderers>;
export type Mhd = ReturnType<typeof useFactoryMhdView>;
type Headers = ReturnType<typeof useFactoryOwnedInventoryHeaders>["regularHeaders"];
type HeaderField = (typeof factoryOwnedInventoryFields)[number];

/** Rows, column-filter menus and totals shared by the phone cards and the desktop tables. */
export type InventoryView = ReturnType<typeof useOwnedInventoryView> & { renderers: Renderers };

export function useOwnedInventoryView(inventory: FactoryLocationInventoryModel, baseMetrics: Metrics, mhd: Mhd) {
  const { col } = baseMetrics;
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const enabled =
    !!companyId &&
    !!inventory.selectedLocation &&
    !inventory.proformaMode &&
    // The zero-stock view adds the catalog's zero-quantity products; rules wait for the whole catalog.
    (!inventory.showZeroStock || inventory.catalogReady) &&
    !inventory.inventoryLoading &&
    !inventory.bookInventoryError;
  // Sorted once per data/view change rather than per layout and per render.
  const sortedRegular = useMemo(
    () => mhd.sortRows(inventory.regularProducts, (prod) => prod.articleCode),
    [mhd, inventory.regularProducts]
  );
  const sortedSpecial = useMemo(
    () => mhd.sortRows(inventory.specialProducts, (prod) => prod.articleCode),
    [mhd, inventory.specialProducts]
  );
  const scope = JSON.stringify([
    companyId,
    inventory.selectedLocation?.id,
    inventory.proformaMode,
    inventory.showZeroStock,
    mhd.mode,
    mhd.revision,
    col("category"),
    col("total_kg"),
  ]);
  const headers = useFactoryOwnedInventoryHeaders({
    enabled,
    regular: sortedRegular,
    special: sortedSpecial,
    nameFor: mhd.nameFor,
    scope,
  });
  const narrowed = !!(headers.regularHeaders?.active || headers.specialHeaders?.active);
  const metrics = narrowed
    ? createFactoryLocationProductMetrics({
        ...inventory,
        regularProducts: headers.regular,
        specialProducts: headers.special,
      })
    : baseMetrics;
  return {
    ...headers,
    inventory,
    metrics,
    narrowed,
    showSpecialSection: headers.special.length > 0 || !!headers.specialHeaders?.active,
    hasCandidates: inventory.regularProducts.length > 0 || inventory.specialProducts.length > 0,
    visibleHeaderFields: factoryOwnedInventoryFields.filter(
      (field) => field === "product" || field === "bales" || col(field)
    ),
  };
}

export function sectionTotals(view: InventoryView, section: "regular" | "special") {
  const { metrics } = view;
  if (section === "regular") {
    const { totalBales: bales, totalKg: kg, totalSellValue: sellValue, totalProdValue: prodValue } = metrics;
    return { products: view.regular.length, bales, kg, sellValue, prodValue };
  }
  const { spTotalBales: bales, spTotalKg: kg, spTotalSellValue: sellValue, spTotalProdValue: prodValue } = metrics;
  return { products: view.special.length, bales, kg, sellValue, prodValue };
}

export function noProductsSuffix(inventory: FactoryLocationInventoryModel, headersActive: boolean) {
  return headersActive || inventory.productSearch || inventory.categoryFilter.length > 0
    ? ` ${factoryStockText("factory-stock.matchingYourFilters")}`
    : ` ${factoryStockText("factory-stock.atThisLocation")}`;
}

export function HeaderFilterChips({
  headers,
  fields,
  label,
}: {
  headers: Headers;
  fields: HeaderField[];
  label: string;
}) {
  if (!headers) return null;
  return (
    <PhoneFilterRow className="print:hidden" aria-label={label}>
      {fields.map((field) => (
        <span key={field}>{headers.render(field, "mobile")}</span>
      ))}
    </PhoneFilterRow>
  );
}
