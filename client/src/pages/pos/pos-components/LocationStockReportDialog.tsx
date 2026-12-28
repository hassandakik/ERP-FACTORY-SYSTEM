// The shop stock-level report dialog (view, print, send to WhatsApp).
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Send } from "lucide-react";
import type { Location, PosStockPrintRow } from "./posTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { TableTotals } from "@/components/ui/table-totals";
import { formatNumber } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

export interface LocationStockReportDialogProps {
  showStockPrompt: boolean;
  setShowStockPrompt: (open: boolean) => void;
  activeLocation: Location | null;
  stockInventoryLoading: boolean;
  stockInventory: PosStockPrintRow[];
  canSendWhatsApp: boolean;
  handleSendWhatsAppReport: () => void;
  sendingWhatsApp: boolean;
  handleStockPrint: () => void;
}

export function LocationStockReportDialog({
  showStockPrompt,
  setShowStockPrompt,
  activeLocation,
  stockInventoryLoading,
  stockInventory,
  canSendWhatsApp,
  handleSendWhatsAppReport,
  sendingWhatsApp,
  handleStockPrint,
}: LocationStockReportDialogProps) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  return (
    <AlertDialog open={showStockPrompt} onOpenChange={setShowStockPrompt}>
      <AlertDialogContent className="max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("pos.locationStockReportDialog.locationStockReport")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("pos.locationStockReportDialog.viewAndShareCurrentStockLevels", { name: activeLocation?.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="max-h-[300px] overflow-y-auto my-4 border rounded-md max-sm:max-h-none max-sm:overflow-visible">
          {stockInventoryLoading ? (
            <div className="p-8 text-center text-muted-foreground">
              {t("pos.locationStockReportDialog.loadingInventory")}
            </div>
          ) : (
            <LocationStockTable stockInventory={stockInventory} />
          )}
        </div>

        <AlertDialogFooter>
          <Button variant="outline" onClick={() => setShowStockPrompt(false)} data-testid="button-close-stock-report">
            {t("pos.locationStockReportDialog.close")}
          </Button>
          {canSendWhatsApp && (
            <Button
              variant="outline"
              onClick={handleSendWhatsAppReport}
              disabled={sendingWhatsApp || !activeLocation?.whatsappGroupChatId}
              className="gap-2"
              data-testid="button-share-stock-wa"
            >
              <Send className="h-4 w-4" />
              {t("pos.locationStockReportDialog.shareOnWhatsapp")}
            </Button>
          )}
          <ExportButton
            kind="print"
            variant="default"
            onClick={handleStockPrint}
            disabled={stockInventoryLoading}
            data-testid="button-print-stock-report"
          />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function LocationStockTable({ stockInventory }: Pick<LocationStockReportDialogProps, "stockInventory">) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <MobileCardsTable className="w-full text-sm border-collapse">
      <thead className="sticky top-0 bg-muted">
        <tr className="border-b">
          <th className="text-start p-2 font-medium">{t("pos.locationStockReportDialog.item")}</th>
          <th className="text-end p-2 font-medium">{t("pos.locationStockReportDialog.stock")}</th>
        </tr>
      </thead>
      <tbody>
        {stockInventory.map((item, idx) => (
          <tr key={idx} className="border-b last:border-0 hover:bg-muted/30">
            <td className="p-2">
              <div className="font-medium">{item.stockItemName}</div>
              <div className="text-xs text-muted-foreground font-mono">{item.stockItemCode}</div>
            </td>
            <td className={`p-2 text-end font-mono ${item.stock <= 0 ? "text-destructive" : ""}`}>{item.stock}</td>
          </tr>
        ))}
        {stockInventory.length === 0 && (
          <tr>
            <td colSpan={2} className="p-8 text-center text-muted-foreground">
              {t("pos.locationStockReportDialog.noInventoryItemsFound")}
            </td>
          </tr>
        )}
      </tbody>
      {stockInventory.length > 0 && (
        <TableTotals
          labelSpan={1}
          totals={[formatNumber(sumRows(stockInventory, (item) => item.stock))]}
          cellClassName="p-2"
        />
      )}
    </MobileCardsTable>
  );
}
