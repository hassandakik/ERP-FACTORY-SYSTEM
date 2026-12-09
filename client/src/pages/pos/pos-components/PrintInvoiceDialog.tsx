// Extracted from ./POSDialogs.tsx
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
import { Send, Plus } from "lucide-react";
import type { Location } from "./posTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PrintInvoiceDialog({
  showPrintDialog,
  editVoucherId,
  setShowPrintDialog,
  handleNewSale,
  navigate,
  canSendWhatsApp,
  activeLocation,
  invoiceWaStatus,
  handleSendInvoiceWhatsApp,
  sendingInvoiceWhatsApp,
  stockWaStatus,
  handleSendStockWhatsApp,
  sendingWhatsApp,
  handlePrint,
}: {
  showPrintDialog: boolean;
  editVoucherId: string | undefined;
  setShowPrintDialog: (open: boolean) => void;
  handleNewSale: () => void;
  navigate: (path: string) => void;
  canSendWhatsApp: boolean;
  activeLocation: Location | null;
  invoiceWaStatus: string;
  handleSendInvoiceWhatsApp: () => void;
  sendingInvoiceWhatsApp: boolean;
  stockWaStatus: string;
  handleSendStockWhatsApp: () => void;
  sendingWhatsApp: boolean;
  handlePrint: () => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <AlertDialog
      open={showPrintDialog}
      onOpenChange={(open) => {
        if (!open) {
          if (editVoucherId) setShowPrintDialog(false);
          else handleNewSale();
        }
      }}
    >
      <AlertDialogContent className="max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("pos.printInvoiceDialog.printInvoice")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("pos.printInvoiceDialog.saleHasBeenSavedSuccessfullyWould")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              if (editVoucherId) {
                setShowPrintDialog(false);
                navigate("/pos-daybook");
              } else {
                handleNewSale();
              }
            }}
            data-testid="button-cancel-print"
          >
            {t("pos.printInvoiceDialog.close")}
          </Button>
          {!editVoucherId && (
            <Button variant="outline" onClick={handleNewSale} className="gap-2" data-testid="button-new-sale-print">
              <Plus className="h-4 w-4" />
              {t("pos.printInvoiceDialog.newSale")}
            </Button>
          )}
          {canSendWhatsApp &&
            activeLocation?.whatsappGroupChatId &&
            (() => {
              if (invoiceWaStatus === "sending") {
                return (
                  <Button variant="outline" disabled className="gap-2" data-testid="button-invoice-wa-sending">
                    <span className="animate-spin inline-block">
                      <Send className="h-4 w-4" />
                    </span>
                    {t("pos.printInvoiceDialog.sendingInvoice")}
                  </Button>
                );
              }
              if (invoiceWaStatus === "sent") {
                return (
                  <Button variant="outline" disabled className="gap-2 opacity-60" data-testid="button-invoice-wa-sent">
                    <Send className="h-4 w-4" />
                    {t("pos.printInvoiceDialog.invoiceSent")}
                  </Button>
                );
              }
              return (
                <Button
                  variant="outline"
                  onClick={handleSendInvoiceWhatsApp}
                  disabled={sendingInvoiceWhatsApp}
                  className="gap-2"
                  data-testid="button-send-whatsapp-invoice"
                >
                  <Send className="h-4 w-4" />
                  {invoiceWaStatus === "failed" ? "Retry Invoice" : "Resend Invoice"}
                </Button>
              );
            })()}
          {canSendWhatsApp &&
            !editVoucherId &&
            (() => {
              const hasWa = !!activeLocation?.whatsappGroupChatId;
              if (stockWaStatus === "sending") {
                return (
                  <Button variant="outline" disabled className="gap-2" data-testid="button-stock-wa-sending">
                    <span className="animate-spin inline-block">
                      <Send className="h-4 w-4" />
                    </span>
                    {t("pos.printInvoiceDialog.sendingStock")}
                  </Button>
                );
              }
              if (stockWaStatus === "sent") {
                return (
                  <Button variant="outline" disabled className="gap-2 opacity-60" data-testid="button-stock-wa-sent">
                    <Send className="h-4 w-4" />
                    {t("pos.printInvoiceDialog.stockSent")}
                  </Button>
                );
              }
              if (stockWaStatus === "not_configured") {
                return (
                  <Button
                    variant="outline"
                    disabled
                    className="gap-2 opacity-60"
                    data-testid="button-stock-wa-none"
                    title={t("pos.printInvoiceDialog.whatsappGroupNotConfiguredForThis")}
                  >
                    <Send className="h-4 w-4" />
                    {t("pos.printInvoiceDialog.noWhatsappGroup")}
                  </Button>
                );
              }
              return (
                <Button
                  variant="outline"
                  onClick={handleSendStockWhatsApp}
                  disabled={sendingWhatsApp || !hasWa}
                  className="gap-2"
                  data-testid="button-send-whatsapp-stock"
                  title={
                    hasWa
                      ? "Send current stock levels to WhatsApp group"
                      : "WhatsApp group not configured for this location"
                  }
                >
                  <Send className="h-4 w-4" />
                  {stockWaStatus === "failed" ? "Retry Stock" : "Send Stock"}
                </Button>
              );
            })()}
          <ExportButton
            kind="print"
            variant="default"
            onClick={() => handlePrint()}
            data-testid="button-confirm-print"
          />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
