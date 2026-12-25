import { TableHead } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

/** The heading of a table's column of row buttons: named, though nothing is shown. */
export function ActionsHead({ className }: { className?: string }) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <TableHead className={className}>
      <span className="sr-only">{t("shell.actions")}</span>
    </TableHead>
  );
}
