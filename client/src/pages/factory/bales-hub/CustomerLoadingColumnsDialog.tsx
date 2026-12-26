import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { COLUMN_OPTIONS, type ColumnKey } from "./customerLoadingTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

interface CustomerLoadingColumnsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  visibleColumns: ReadonlySet<ColumnKey>;
  onToggleColumn: (key: ColumnKey, checked: boolean) => void;
  onShowAll: () => void;
}

export function CustomerLoadingColumnsDialog({
  open,
  onOpenChange,
  visibleColumns,
  onToggleColumn,
  onShowAll,
}: CustomerLoadingColumnsDialogProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-hidden rounded-2xl border-border p-0">
        <DialogHeader className="border-b bg-blue-50 px-5 py-4 dark:border-slate-700 dark:bg-[hsl(var(--factory-hue)_51%_21%)] ">
          <DialogTitle className="text-lg font-bold">{t("factory-stock.visibleColumns")}</DialogTitle>
          <DialogDescription>{t("factory-stock.chooseWhichColumnsTo")}</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[55vh] gap-2 overflow-y-auto px-5 py-4 sm:grid-cols-2 max-sm:max-h-none max-sm:overflow-visible">
          {COLUMN_OPTIONS.map((column) => (
            <label
              key={column.key}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-slate-50/70 p-3 text-sm transition-colors hover:bg-indigo-50 dark:bg-slate-800/40 dark:hover:bg-indigo-500/10"
            >
              <Checkbox
                checked={visibleColumns.has(column.key)}
                onCheckedChange={(checked) => onToggleColumn(column.key, Boolean(checked))}
              />
              <span>{column.label}</span>
            </label>
          ))}
        </div>
        <DialogFooter className="gap-2 border-t bg-muted px-5 py-4 dark:border-slate-700 sm:justify-between">
          <Button variant="outline" onClick={onShowAll}>
            {t("factory-stock.showAll")}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{t("factory-stock.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
