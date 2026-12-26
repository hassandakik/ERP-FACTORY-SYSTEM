// Extracted from ./RawStockOperationsPanelSection.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "../../shared/ActionsTableHead";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockRecalcBatchesHeader() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <ActionsTableHead className="w-6" />
        <TableHead>{t("factory-raw.batch")}</TableHead>
        <TableHead>{t("factory-raw.date")}</TableHead>
        <TableHead>{t("factory-raw.status")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.totalKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.fromSelectedKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.oldKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.newKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.kg20")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.total2")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.change")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.bales")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
