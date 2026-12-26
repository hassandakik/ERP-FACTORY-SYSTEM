// Extracted from ./RawStockOperationsPanelSection.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function RawStockRecalcContainersHeader({
  allSelected,
  toggleAll,
}: {
  allSelected: boolean;
  toggleAll: () => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <TableHead className="w-10">
          <Checkbox
            aria-label={t("factory-raw.selectAll")}
            checked={allSelected}
            onCheckedChange={toggleAll}
            data-testid="checkbox-select-all"
          />
        </TableHead>
        <TableHead>{t("factory-raw.container")}</TableHead>
        <TableHead>{t("factory-raw.status")}</TableHead>
        <TableHead>{t("factory-raw.supplier")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.receivedKg2")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.remainingKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.currentKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.correctedKg")}</TableHead>
        <TableHead className="text-end">{t("factory-raw.change")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
