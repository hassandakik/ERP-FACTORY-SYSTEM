import { TableHead } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

/** Header of a table's actions column: no visible title, but a name for screen readers. */
export function ActionsHead({ className }: { className?: string }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <TableHead className={className}>
      <span className="sr-only">{t("factory-loading.actions")}</span>
    </TableHead>
  );
}
