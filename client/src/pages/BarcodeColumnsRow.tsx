import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { importStockItemsCatalog } from "@/i18n/catalog/import-stock-items";

export function BarcodeColumnsRow() {
  const { t } = useModuleTranslation(importStockItemsCatalog);
  return (
    <tr className="border-b">
      <th className="text-start p-2 text-sm font-medium w-8">#</th>
      <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.itemCode")}</th>
      <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.barcode")}</th>
      <th className="text-start p-2 text-sm font-medium">{t("import-stock-items.status")}</th>
    </tr>
  );
}
