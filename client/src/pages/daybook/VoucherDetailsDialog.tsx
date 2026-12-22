import { renderPurchaseEntries } from "./renderPurchaseEntries";
import { useVoucherTransferDetail } from "./useVoucherTransferDetail";
import { voucherDialogPresentation } from "./voucherDialogPresentation";
/**
 * Voucher details dialog.
 *
 * Keeps its original import path and named export; the per-voucher-type bodies
 * now live under ./voucherdetailsdialog (purchase, sales/POS, ledger/stock and
 * revision history). This file owns only the dialog frame, the summary header,
 * the profit filter chips and the footer actions.
 */
import { useState } from "react";
import { gcChargeIdFromView } from "@shared/goldenCoastDaybookIds";
import { FxRevaluationCorrectionDialog } from "./FxRevaluationCorrectionDialog";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { VoucherCostCenters } from "@/components/financial/VoucherCostCenters";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { RetailSaleVoucherDetails } from "./voucherdetailsdialog/RetailSaleVoucherDetails";
import { RetailSupplierReceiptDetails } from "./RetailSupplierReceiptDetails";
import { LedgerVoucherEntries } from "./voucherdetailsdialog/LedgerVoucherEntries";
import { LocalVoucherNoteItems, OwnerVoucherNoteItems } from "./voucherdetailsdialog/VoucherNoteItems";
import { VoucherRevisionHistory } from "./voucherdetailsdialog/VoucherRevisionHistory";
import { InvoiceVoucherSummary } from "./InvoiceVoucherSummary";
import { VoucherDetailsDialogFooter } from "./VoucherDetailsDialogFooter";
import { renderSalesVoucherEntries, renderVoucherDetailsDialogDiv } from "./salesVoucherDetails";

export function VoucherDetailsDialog(props: VoucherDetailsDialogProps) {
  const { selectedVoucher } = props;

  const appMode = useAppMode();
  const language = useApplicationLanguageCode();
  const company = useOptionalCompany()?.selectedCompany;
  const [correctFxOpen, setCorrectFxOpen] = useState(false);
  const { transferDetail, isStockTransferType } = useVoucherTransferDetail(props);

  if (!selectedVoucher) return null;

  const {
    retailSaleId,
    isRetailSale,
    retailPurchaseId,
    localNote,
    ownerNoteItems,
    showNoteItems,
    description,
    isPOSUser,
    isAutomaticFx,
    mayCorrectFx,
    resolveEntryName,
    isInvoiceLike,
    isSalesLike,
    gcOwnerWithdrawalPresentation,
  } = voucherDialogPresentation(props, selectedVoucher, company, language);

  const renderVoucherEntries = () => {
    if (props.viewEntriesLoading)
      return (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      );
    return (
      <div className="border rounded-lg overflow-hidden">
        {selectedVoucher.voucherType === "Purchase" ? (
          renderPurchaseEntries(props, isPOSUser, appMode, company)
        ) : isSalesLike ? (
          renderSalesVoucherEntries({
            viewVoucherEntries: props.viewVoucherEntries,
            viewProfitFilter: props.viewProfitFilter,
            isPOSUser,
            cashAccountBalance: props.cashAccountBalance,
            entryBalances: props.entryBalances,
            selectedDialogRow: props.selectedDialogRow,
            setSelectedDialogRow: props.setSelectedDialogRow,
            formatAmount: props.formatAmount,
          })
        ) : (
          <LedgerVoucherEntries
            selectedVoucher={selectedVoucher}
            viewVoucherEntries={gcOwnerWithdrawalPresentation.entries}
            isPOSUser={isPOSUser}
            isStockTransferType={isStockTransferType}
            transferDetail={transferDetail}
            cashAccountBalance={props.cashAccountBalance}
            entryBalances={gcOwnerWithdrawalPresentation.entryBalances}
            formatAmount={props.formatAmount}
            resolveEntryName={resolveEntryName}
            user={props.user}
          />
        )}
      </div>
    );
  };
  const renderVoucherRevisionHistory = () => <div className="space-y-4">
    {renderVoucherDetailsDialogDiv({
      showNoteItems,
      language,
      isRetailSale,
      viewEntriesLoading: props.viewEntriesLoading,
      isSalesLike,
      isPOSUser,
      viewProfitFilter: props.viewProfitFilter,
      setViewProfitFilter: props.setViewProfitFilter,
    })}

    {renderVoucherEntries()}

    {!props.crossCompanyPreview && appMode === "erp" && gcChargeIdFromView(selectedVoucher.id) === null && <VoucherCostCenters voucherId={selectedVoucher.id} />}

    {props.isStockTransferVoucher && (
      <VoucherRevisionHistory
        voucherRevisions={props.voucherRevisions}
        revisionsLoading={props.revisionsLoading}
        revisionsError={props.revisionsError}
        revisionsErrorMessage={props.revisionsErrorMessage}
        retryVoucherRevisions={props.retryVoucherRevisions}
      />
    )}
  </div>;
  return (
    <>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent className="w-full max-w-[95vw] md:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Voucher Details</DialogTitle>
            <DialogDescription>
              {selectedVoucher.voucherType === "Purchase"
                ? "View voucher information"
                : `${selectedVoucher.voucherNumber} — ${props.formatDisplayDate(selectedVoucher.voucherDate)}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {isInvoiceLike ? (
              <InvoiceVoucherSummary
                formatDisplayDate={props.formatDisplayDate}
                selectedVoucher={selectedVoucher}
                isSalesLike={isSalesLike}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1">
                  <span className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                    Description
                  </span>
                  <p className="text-sm leading-relaxed">{description || "No description provided."}</p>
                </div>
                <div className="space-y-1 md:text-end">
                  <span className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Created At</span>
                  <p className="text-sm font-mono">
                    {props.formatDisplayDate(selectedVoucher.createdAt)}{" "}
                    {props.formatDisplayTime(selectedVoucher.createdAt)}
                  </p>
                </div>
              </div>
            )}

            {gcChargeIdFromView(selectedVoucher.id) !== null && (
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <p>Charge allocated within {selectedVoucher.gcSourceVoucherNumber || "the original offload journal"}. This payment view is read-only.</p>
                {selectedVoucher.gcOffloadViewId && (
                  <Button variant="outline" onClick={() => {
                    props.onOpenChange(false);
                    props.navigate(`/offloads/${selectedVoucher.gcOffloadViewId}`);
                  }}>Open Offload</Button>
                )}
              </div>
            )}
            {props.open && localNote && company && gcChargeIdFromView(selectedVoucher.id) === null && (
              <LocalVoucherNoteItems
                companyId={company.id}
                voucherId={selectedVoucher.id}
                voucherType={selectedVoucher.voucherType}
              />
            )}
            <OwnerVoucherNoteItems open={props.open} items={ownerNoteItems} voucherType={selectedVoucher.voucherType} />

            {props.open && company && retailSaleId !== null && (
              <RetailSaleVoucherDetails
                key={`${company.id}:${selectedVoucher.id}`}
                companyId={company.id}
                voucherId={selectedVoucher.id}
                saleId={retailSaleId}
                currency={props.viewVoucherEntries.find((entry) => entry.transactionCurrency)?.transactionCurrency}
                locationName={selectedVoucher.locationName}
              />
            )}
            {props.open && company && retailPurchaseId !== null && (
              <RetailSupplierReceiptDetails
                key={`${company.id}:${retailPurchaseId}`}
                companyId={company.id}
                receiptId={retailPurchaseId}
                voucherId={selectedVoucher.id}
              />
            )}
            {renderVoucherRevisionHistory()}
          </div>

          {props.crossCompanyPreview && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={props.crossCompanyPreview.onOpenOwnerDaybook}>
                Open in owner’s Daybook
              </Button>
            </div>
          )}
          <VoucherDetailsDialogFooter
            onOpenChange={props.onOpenChange}
            mayCorrectFx={mayCorrectFx}
            startFxCorrection={() => {
              if (props.onCloseForFxCorrection) props.onCloseForFxCorrection();
              else props.onOpenChange(false);
              setCorrectFxOpen(true);
            }}
            isAutomaticFx={isAutomaticFx}
            canEdit={props.canEdit}
            selectedVoucher={selectedVoucher}
            purchaseOrderData={props.purchaseOrderData}
            navigate={props.navigate}
            handleEdit={props.handleEdit}
          />
        </DialogContent>
      </Dialog>
      {mayCorrectFx && (
        <FxRevaluationCorrectionDialog
          open={correctFxOpen}
          onOpenChange={(open) => {
            setCorrectFxOpen(open);
            if (!open) props.onFxCorrectionClosed?.();
          }}
          voucher={selectedVoucher}
          sameDateByDefault={company?.code === "ZM"}
        />
      )}
    </>
  );
}
