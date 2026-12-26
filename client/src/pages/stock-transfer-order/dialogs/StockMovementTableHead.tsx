import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";
// Extracted from ./StockMovementDialog.tsx
export function StockMovementTableHead() {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  return (
    <thead className="sticky top-0 z-10">
      <tr className="bg-muted border-b">
        <th rowSpan={2} className="text-start align-bottom px-3 py-2 border-e font-semibold w-28">
          {t("stock-transfer-order.month")}
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-muted-foreground">
          {t("stock-transfer-order.opening")}
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-success-soft-foreground">
          {t("stock-transfer-order.stockIn")}
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-destructive-soft-foreground">
          {t("stock-transfer-order.stockOut")}
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 font-semibold text-primary">
          {t("stock-transfer-order.closing")}
        </th>
      </tr>
      <tr className="bg-muted/70 border-b text-xs">
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">
          {t("stock-transfer-order.qty")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">
          {t("stock-transfer-order.rate")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">
          {t("stock-transfer-order.value")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">
          {t("stock-transfer-order.qty")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">
          {t("stock-transfer-order.rate")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">
          {t("stock-transfer-order.value")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">
          {t("stock-transfer-order.qty")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">
          {t("stock-transfer-order.rate")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">
          {t("stock-transfer-order.value")}
        </th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">{t("stock-transfer-order.qty")}</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">{t("stock-transfer-order.rate")}</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">{t("stock-transfer-order.value")}</th>
      </tr>
    </thead>
  );
}
