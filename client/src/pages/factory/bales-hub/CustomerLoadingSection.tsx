// Extracted from ./CustomerLoadingProductToolbar.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { useCustomerLoadingState } from "./useCustomerLoadingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function CustomerLoadingSection({
  allVisibleSelected,
  isColumnVisible,
  setDraftQuantities,
  setSelectedProductIds,
  visibleProducts,
}: Pick<
  ReturnType<typeof useCustomerLoadingState>,
  "allVisibleSelected" | "isColumnVisible" | "setDraftQuantities" | "setSelectedProductIds" | "visibleProducts"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted shadow-[0_1px_0_hsl(var(--border))] dark:bg-[hsl(var(--factory-hue)_39%_24%)]">
      <tr className="text-start text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <th className="sticky start-0 z-40 w-12 bg-muted px-3 py-3 dark:bg-[hsl(var(--factory-hue)_39%_24%)]">
          <Checkbox
            checked={allVisibleSelected}
            onCheckedChange={(checked) => {
              setSelectedProductIds((current) => {
                const next = new Set(current);
                for (const p of visibleProducts) checked ? next.add(p.id) : next.delete(p.id);
                return next;
              });
              if (checked)
                setDraftQuantities((current) => {
                  const next = { ...current };
                  visibleProducts.forEach((p) => {
                    if (!next[p.id]) next[p.id] = "1";
                  });
                  return next;
                });
            }}
            aria-label={t("factory-stock.selectVisibleProducts")}
          />
        </th>
        <ProductHeadings isColumnVisible={isColumnVisible} />
        {isColumnVisible("weight") && <th className="px-4 py-3 text-end font-medium">{t("factory-stock.wtBale")}</th>}
        {isColumnVisible("sellPrice") && (
          <th className="px-4 py-3 text-end font-medium">{t("factory-stock.sellPrice")}</th>
        )}
        {isColumnVisible("availableStock") && (
          <th className="px-4 py-3 text-end font-medium">{t("factory-stock.availableStock")}</th>
        )}
        {isColumnVisible("status") && <th className="px-4 py-3 font-medium">{t("factory-stock.status")}</th>}
        {isColumnVisible("totalLoaded") && (
          <th className="px-4 py-3 text-end font-medium">{t("factory-stock.totalLoaded")}</th>
        )}
        {isColumnVisible("totalKg") && <th className="px-4 py-3 text-end font-medium">{t("factory-stock.totalKg")}</th>}
        {isColumnVisible("lastLoaded") && <th className="px-4 py-3 font-medium">{t("factory-stock.lastLoaded")}</th>}
        {isColumnVisible("qty") && <th className="px-4 py-3 text-end font-medium">{t("factory-stock.qty")}</th>}
      </tr>
    </thead>
  );
}

function ProductHeadings({ isColumnVisible }: Pick<ReturnType<typeof useCustomerLoadingState>, "isColumnVisible">) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {isColumnVisible("articleCode") && (
        <th className="min-w-[130px] px-4 py-3 font-medium">{t("factory-stock.articleCode")}</th>
      )}
      {isColumnVisible("product") && (
        <th className="min-w-[220px] px-4 py-3 font-medium">{t("factory-stock.product")}</th>
      )}
      {isColumnVisible("arabicName") && (
        <th className="min-w-[180px] px-4 py-3 font-medium">{t("factory-stock.arabicName")}</th>
      )}
      {isColumnVisible("category") && <th className="px-4 py-3 font-medium">{t("factory-stock.category")}</th>}
    </>
  );
}
