import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { EXPORT_FROM_INPUT, EXPORT_TO_INPUT } from "../balesHistoryA11y";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog4({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    showExportDialog,
    setShowExportDialog,
    exportFrom,
    setExportFrom,
    exportTo,
    setExportTo,
    exportLoading,
    handleExport,
  } = model;
  return (
    <Dialog open={showExportDialog} onOpenChange={setShowExportDialog}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("factory-stock.exportStockRegister")}</DialogTitle>
          <DialogDescription>{t("factory-stock.exportsAllBalesAll")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="flex gap-3">
            <BrowseRangeNavigation
              from={exportFrom}
              to={exportTo}
              onChange={(from, to) => {
                setExportFrom(from);
                setExportTo(to);
              }}
              scopeKey="bales-export"
              active={!exportLoading}
              primary={false}
            >
              <div className="flex min-w-0 flex-wrap items-end gap-2">
                <div className="flex-1">
                  <p className="text-sm text-muted-foreground mb-1">{t("factory-stock.fromDate")}</p>
                  <Input
                    type="date"
                    value={exportFrom}
                    onChange={(e) => setExportFrom(e.target.value)}
                    {...EXPORT_FROM_INPUT}
                  />
                </div>
                <div className="flex-1">
                  <p className="text-sm text-muted-foreground mb-1">{t("factory-stock.toDate")}</p>
                  <Input
                    type="date"
                    value={exportTo}
                    onChange={(e) => setExportTo(e.target.value)}
                    {...EXPORT_TO_INPUT}
                  />
                </div>
              </div>
            </BrowseRangeNavigation>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowExportDialog(false)} disabled={exportLoading}>
            {t("factory-stock.cancel")}
          </Button>
          <ExportButton
            variant="default"
            onClick={voidAsync(handleExport)}
            disabled={exportLoading}
            busy={exportLoading}
            data-testid="button-confirm-export"
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
