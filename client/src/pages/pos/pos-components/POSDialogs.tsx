import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { AlertCircle, Trash2, Check } from "lucide-react";

import type { Location, PosDraftSummary, PosStockPrintRow } from "./posTypes";
import { PrintInvoiceDialog } from "./PrintInvoiceDialog";
import { LocationStockReportDialog } from "./LocationStockReportDialog";
import { activationProps } from "@/lib/keyboardActivation";
import { confirmDestructive } from "@/components/ConfirmHost";

export interface POSDialogsProps {
  zeroStockAlert: boolean;
  setZeroStockAlert: (open: boolean) => void;
  zeroStockItem: string;
  showDraftDialog: boolean;
  setShowDraftDialog: (open: boolean) => void;
  drafts: PosDraftSummary[];
  handleLoadDraft: (id: number) => void;
  deleteDraftMutation: { isPending?: boolean; mutate: (id: number) => void };
  allowDraftMutations?: boolean;
  showPrintDialog: boolean;
  setShowPrintDialog: (open: boolean) => void;
  editVoucherId?: string;
  handleNewSale: () => void;
  navigate: (path: string) => void;
  activeLocation: Location | null;
  invoiceWaStatus: string;
  handleSendInvoiceWhatsApp: () => void;
  sendingInvoiceWhatsApp: boolean;
  stockWaStatus: string;
  handleSendStockWhatsApp: () => void;
  sendingWhatsApp: boolean;
  /** False for read-only roles: WhatsApp send buttons are hidden. */
  canSendWhatsApp?: boolean;
  handlePrint: () => void;
  isCreditSale: boolean;
  showStockPrompt: boolean;
  setShowStockPrompt: (open: boolean) => void;
  stockInventoryLoading: boolean;
  handleStockPrint: () => void;
  handleSendWhatsAppReport: () => void;
  stockInventory: PosStockPrintRow[];
  stockPrintRef: React.RefObject<HTMLDivElement | null>;
}

export function POSDialogs({
  zeroStockAlert,
  setZeroStockAlert,
  zeroStockItem,
  showDraftDialog,
  setShowDraftDialog,
  drafts,
  handleLoadDraft,
  deleteDraftMutation,
  allowDraftMutations = true,
  showPrintDialog,
  setShowPrintDialog,
  editVoucherId,
  handleNewSale,
  navigate,
  activeLocation,
  invoiceWaStatus,
  handleSendInvoiceWhatsApp,
  sendingInvoiceWhatsApp,
  stockWaStatus,
  handleSendStockWhatsApp,
  sendingWhatsApp,
  canSendWhatsApp = true,
  handlePrint,
  showStockPrompt,
  setShowStockPrompt,
  stockInventoryLoading,
  handleStockPrint,
  handleSendWhatsAppReport,
  stockInventory,
  stockPrintRef,
}: POSDialogsProps) {
  return (
    <>
      {/* Zero Stock Alert Dialog */}
      <AlertDialog open={zeroStockAlert} onOpenChange={setZeroStockAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-destructive" />
              Out of Stock
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium">{zeroStockItem}</span> cannot be added because it has 0 stock available.
              Please check inventory or select a different item.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button onClick={() => setZeroStockAlert(false)} data-testid="button-close-alert">
              OK
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Draft Restore Dialog */}
      <AlertDialog open={showDraftDialog} onOpenChange={setShowDraftDialog}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Drafts</AlertDialogTitle>
            <AlertDialogDescription>
              You have {drafts.length} unsaved transaction drafts for this location.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-[300px] overflow-y-auto space-y-2 my-4">
            {drafts.map((draft) => (
              <DraftListItem
                key={draft.id}
                draft={draft}
                handleLoadDraft={handleLoadDraft}
                deleteDraftMutation={deleteDraftMutation}
                allowDraftMutations={allowDraftMutations}
              />
            ))}
          </div>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setShowDraftDialog(false)} data-testid="button-close-drafts">
              Close
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Print Dialog */}
      <PrintInvoiceDialog
        showPrintDialog={showPrintDialog}
        editVoucherId={editVoucherId}
        setShowPrintDialog={setShowPrintDialog}
        handleNewSale={handleNewSale}
        navigate={navigate}
        canSendWhatsApp={canSendWhatsApp}
        activeLocation={activeLocation}
        invoiceWaStatus={invoiceWaStatus}
        handleSendInvoiceWhatsApp={handleSendInvoiceWhatsApp}
        sendingInvoiceWhatsApp={sendingInvoiceWhatsApp}
        stockWaStatus={stockWaStatus}
        handleSendStockWhatsApp={handleSendStockWhatsApp}
        sendingWhatsApp={sendingWhatsApp}
        handlePrint={handlePrint}
      />

      {/* Stock Report Prompt Dialog */}
      <LocationStockReportDialog
        showStockPrompt={showStockPrompt}
        setShowStockPrompt={setShowStockPrompt}
        activeLocation={activeLocation}
        stockInventoryLoading={stockInventoryLoading}
        stockInventory={stockInventory}
        canSendWhatsApp={canSendWhatsApp}
        handleSendWhatsAppReport={handleSendWhatsAppReport}
        sendingWhatsApp={sendingWhatsApp}
        handleStockPrint={handleStockPrint}
      />

      {/* Hidden printer template for stock report */}
      <div style={{ display: "none" }}>
        <div
          ref={stockPrintRef as React.RefObject<HTMLDivElement>}
          className="p-8 bg-white text-black"
          style={{ width: "800px", fontFamily: "monospace" }}
        >
          <div className="text-center border-b-2 border-black pb-4 mb-4">
            <h1 className="text-2xl font-bold uppercase">Stock Level Report</h1>
            <p className="text-lg">
              Location: {activeLocation?.name} ({activeLocation?.code})
            </p>
            <p className="text-sm">Printed: {new Date().toLocaleString()}</p>
          </div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b-2 border-black">
                <th className="text-left py-2">ITEM DESCRIPTION</th>
                <th className="text-left py-2">CODE</th>
                <th className="text-right py-2">QTY</th>
              </tr>
            </thead>
            <tbody>
              {stockInventory.map((item, idx) => (
                <tr key={idx} className="border-b border-gray-300">
                  <td className="py-2 font-bold">{item.stockItemName}</td>
                  <td className="py-2">{item.stockItemCode}</td>
                  <td className="py-2 text-right font-bold">{item.stock}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-black">
                <td colSpan={2} className="py-2 font-bold text-right">
                  TOTAL UNITS:
                </td>
                <td className="py-2 text-right font-bold">
                  {stockInventory.reduce((sum, item) => sum + (Number(item.stock) || 0), 0)}
                </td>
              </tr>
            </tfoot>
          </table>
          <div className="mt-8 text-center text-sm border-t pt-4">
            <p>*** END OF REPORT ***</p>
          </div>
        </div>
      </div>
    </>
  );
}

function DraftListItem({
  draft,
  handleLoadDraft,
  deleteDraftMutation,
  allowDraftMutations,
}: {
  draft: PosDraftSummary;
  handleLoadDraft: POSDialogsProps["handleLoadDraft"];
  deleteDraftMutation: POSDialogsProps["deleteDraftMutation"];
  allowDraftMutations: boolean;
}) {
  return (
    <div className="flex items-center justify-between p-3 border rounded-md hover:bg-muted/50 transition-colors">
      <div className="flex-1 min-w-0 mr-4 cursor-pointer" {...activationProps(() => handleLoadDraft(draft.id))}>
        {(() => {
          const count = parseInt(String(draft.item_count ?? draft.itemCount ?? 0), 10);
          const totalQty = parseFloat(String(draft.total_qty ?? draft.totalQty ?? 0));
          const totalAmount = parseFloat(String(draft.total_amount ?? draft.totalAmount ?? 0));
          return (
            <>
              <p className="text-sm font-medium">
                {count === 0
                  ? "Empty draft"
                  : `${count} item${count !== 1 ? "s" : ""} · ${totalQty % 1 === 0 ? totalQty : totalQty.toFixed(2)} qty`}
              </p>
              {count > 0 && (
                <p className="text-xs text-muted-foreground font-medium">
                  Total: $
                  {totalAmount.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {new Date(
                  String(draft.updated_at || draft.updatedAt || draft.created_at || draft.createdAt || "")
                ).toLocaleString()}
              </p>
            </>
          );
        })()}
      </div>
      <div className="flex items-center gap-1">
        <Button
          aria-label="Open"
          variant="ghost"
          size="icon"
          onClick={() => handleLoadDraft(draft.id)}
          data-testid={`button-load-draft-${draft.id}`}
        >
          <Check className="h-4 w-4 text-green-600" />
        </Button>
        {allowDraftMutations && (
          <Button
            aria-label="Delete"
            variant="ghost"
            size="icon"
            onClick={async () => {
              if (await confirmDestructive("Delete")) deleteDraftMutation.mutate(draft.id);
            }}
            disabled={deleteDraftMutation.isPending}
            data-testid={`button-delete-draft-${draft.id}`}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        )}
      </div>
    </div>
  );
}
