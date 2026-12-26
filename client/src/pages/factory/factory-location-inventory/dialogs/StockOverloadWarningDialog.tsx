/**
 * StockOverloadWarningDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

type StockOverloadWarningRow = {
  articleCode: string;
  productName: string;
  requested: number;
  available: number;
};

const STOCK_OVERLOAD_WARNING_DIALOG_COLUMNS: DataTableColumn<StockOverloadWarningRow>[] = [
  {
    id: "code",
    header: <FactoryStockMessage k="factory-stock.code" />,
    className: "font-mono text-xs",
    cell: (item) => item.articleCode,
  },
  {
    id: "product",
    header: <FactoryStockMessage k="factory-stock.product" />,
    className: "text-sm",
    cell: (item) => item.productName,
  },
  {
    id: "requested",
    header: <FactoryStockMessage k="factory-stock.requested" />,
    numeric: true,
    className: "font-mono font-semibold text-destructive",
    cell: (item) => item.requested,
  },
  {
    id: "available",
    header: <FactoryStockMessage k="factory-stock.available2" />,
    numeric: true,
    className: "font-mono text-muted-foreground",
    cell: (item) => item.available,
  },
];

export function StockOverloadWarningDialog({
  overloadWarning,
  setOverloadWarning,
}: {
  overloadWarning: {
    open: boolean;
    items: Array<{ articleCode: string; productName: string; requested: number; available: number }>;
    pendingFn: (() => void) | null;
  };
  setOverloadWarning: React.Dispatch<
    React.SetStateAction<{
      open: boolean;
      items: Array<{ articleCode: string; productName: string; requested: number; available: number }>;
      pendingFn: (() => void) | null;
    }>
  >;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Dialog
      open={overloadWarning.open}
      onOpenChange={(open) => {
        if (!open) setOverloadWarning({ open: false, items: [], pendingFn: null });
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle data-testid="text-overload-warning-title">{t("factory-stock.stockOverloadWarning")}</DialogTitle>
          <DialogDescription>{t("factory-stock.theFollowingItemsExceed")}</DialogDescription>
        </DialogHeader>
        <div className="overflow-auto max-h-[300px] max-sm:max-h-none max-sm:overflow-visible">
          <DataTable
            columns={STOCK_OVERLOAD_WARNING_DIALOG_COLUMNS}
            rows={overloadWarning.items}
            rowKey={(item) => item.articleCode}
            rowProps={(item) => ({ "data-testid": `row-overload-${item.articleCode}` })}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => setOverloadWarning({ open: false, items: [], pendingFn: null })}
            data-testid="button-overload-cancel"
          >
            {t("factory-stock.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              const fn = overloadWarning.pendingFn;
              setOverloadWarning({ open: false, items: [], pendingFn: null });
              fn?.();
            }}
            data-testid="button-overload-proceed"
          >
            {t("factory-stock.proceedAnyway")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
