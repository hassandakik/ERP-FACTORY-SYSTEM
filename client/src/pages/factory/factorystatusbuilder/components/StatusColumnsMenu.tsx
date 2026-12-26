import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Columns3 } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/** The sheet's "Columns" menu: show or hide each column, or show them all. */
export function StatusColumnsMenu({
  columns,
  hiddenColumnIds,
  onSetHidden,
  onShowAll,
}: {
  columns: Array<{ id: string; label: string }>;
  hiddenColumnIds: string[];
  onSetHidden: (columnId: string, hidden: boolean) => void;
  onShowAll: () => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0 rounded-lg border-border/70 bg-background/80 text-foreground shadow-sm"
          data-testid="sb-button-columns"
          aria-label={t("factory-setup.chooseVisibleColumns")}
        >
          <Columns3 className="me-1.5 h-4 w-4 text-blue-500" />
          {t("factory-setup.columns")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-lg">
        <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
          {t("factory-setup.showOrHideColumns")}
        </div>
        <DropdownMenuSeparator />
        {columns.map((col, ci) => (
          <DropdownMenuCheckboxItem
            key={col.id}
            checked={!hiddenColumnIds.includes(col.id)}
            onCheckedChange={(checked) => onSetHidden(col.id, !checked)}
            data-testid={`sb-toggle-column-${ci}`}
          >
            <span className="truncate">{col.label || t("factory-setup.column2", { value: String(ci + 1) })}</span>
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onShowAll} data-testid="sb-show-all-columns">
          {t("factory-setup.showAllColumns")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
