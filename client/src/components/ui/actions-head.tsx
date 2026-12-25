import { TableHead } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

/** The heading of a table's column of row buttons: named, though nothing is shown. */
export function ActionsHead({ className }: { className?: string }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <TableHead className={className}>
      <span className="sr-only">{t("panels.actions")}</span>
    </TableHead>
  );
}
