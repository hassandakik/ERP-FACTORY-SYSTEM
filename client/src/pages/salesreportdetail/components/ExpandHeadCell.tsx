import { TableHead } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

/** The narrow header over the expand chevrons, named for screen readers. */
export function ExpandHeadCell() {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <TableHead className="w-6">
      <span className="sr-only">{t("sales-report.details")}</span>
    </TableHead>
  );
}
