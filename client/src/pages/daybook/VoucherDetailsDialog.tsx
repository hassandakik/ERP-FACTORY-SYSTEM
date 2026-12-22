/**
 * Voucher details dialog.
 *
 * Keeps its original import path and named export; the per-voucher-type bodies
 * now live under ./voucherdetailsdialog (purchase, sales/POS, ledger/stock and
 * revision history). This file owns only the dialog frame, the summary header,
 * the profit filter chips and the footer actions.
 */
import { gcChargeIdFromView } from "@shared/goldenCoastDaybookIds";
import { defined } from "@shared/defined";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { showVoucherNoteItems } from "@shared/voucherNoteItems";
import { useState } from "react";
import { FxRevaluationCorrectionDialog } from "./FxRevaluationCorrectionDialog";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { voucherNoteLabels } from "@/i18n/voucherKpiTranslations";
import { useAppMode } from "@/contexts/AppModeContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { VoucherCostCenters } from "@/components/financial/VoucherCostCenters";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { createEntryNameResolver } from "./voucherdetailsdialog/utils";
import { PurchaseVoucherEntries } from "./voucherdetailsdialog/PurchaseVoucherEntries";
import { RetailSaleVoucherDetails, retailSaleIdFromVoucher } from "./voucherdetailsdialog/RetailSaleVoucherDetails";
import { RetailSupplierReceiptDetails, retailPurchaseIdFromVoucher } from "./RetailSupplierReceiptDetails";
import { LedgerVoucherEntries } from "./voucherdetailsdialog/LedgerVoucherEntries";
import { LocalVoucherNoteItems, VoucherNoteItems } from "./voucherdetailsdialog/VoucherNoteItems";
import { VoucherRevisionHistory } from "./voucherdetailsdialog/VoucherRevisionHistory";
import { InvoiceVoucherSummary } from "./InvoiceVoucherSummary";
import { VoucherDetailsDialogFooter } from "./VoucherDetailsDialogFooter";
import { projectGcOwnerWithdrawalForDisplay } from "./voucherGcOwnerWithdrawalDisplay";
import { API } from "@/lib/api/endpoints";
import { renderSalesVoucherEntries, renderVoucherDetailsDialogDiv } from "./salesVoucherDetails";

export function VoucherDetailsDialog(props: VoucherDetailsDialogProps) {
  const { selectedVoucher } = props;
  const { employees = [], ledgerAccounts = [], bankAccounts = [] } = props;
  const appMode = useAppMode();
  const language = useApplicationLanguageCode();
  const company = useOptionalCompany()?.selectedCompany;
  const [correctFxOpen, setCorrectFxOpen] = useState(false);
  const isStockTransferType =
    selectedVoucher?.voucherType === "Stock Transfer" ||
    selectedVoucher?.voucherType === "StockTransfer" ||
    selectedVoucher?.voucherType === "Transfer";

  const { data: voucherDetail } = useQuery({
    queryKey: [API.vouchers.root.path, selectedVoucher?.id, "detail-transfer"],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/vouchers/${defined(selectedVoucher, "selected voucher").id}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!selectedVoucher?.id && isStockTransferType && props.open && !props.crossCompanyPreview,
    staleTime: 30_000,
  });

  const transferDetail = props.crossCompanyPreview
    ? props.crossCompanyPreview.transferData
    : (voucherDetail?.transferData ?? null);

  if (!selectedVoucher) return null;

  const retailSaleId =
    !props.crossCompanyPreview && company?.companyType === "retail" ? retailSaleIdFromVoucher(selectedVoucher) : null;
  const isRetailSale = retailSaleId !== null && !!company;
  const retailPurchaseId =
    !props.crossCompanyPreview &&
    company?.companyType === "retail" &&
    !hasRolePermission(props.user?.role, "pos.terminal")
      ? retailPurchaseIdFromVoucher(selectedVoucher)
      : null;
  const localNote = !props.crossCompanyPreview && showVoucherNoteItems(company?.code, selectedVoucher.voucherType);
  const ownerNoteItems = props.crossCompanyPreview?.noteItems;
  const showNoteItems = localNote || ownerNoteItems !== undefined;
  // The writer historically used "for customer return" as a default in both directions.
  const description =
    showNoteItems &&
    selectedVoucher.voucherType === "Debit Note" &&
    selectedVoucher.description === "Debit Note for customer return"
      ? voucherNoteLabels.stockIssued[language]
      : selectedVoucher.description;
  const isPOSUser = !props.user || hasRolePermission(props.user?.role, "pos.terminal");
  const isJournalTransfer = () =>
    selectedVoucher.voucherType === "Journal" &&
    ((selectedVoucher.description ?? "").startsWith("Automatic FX revaluation (") ||
      (selectedVoucher.description ?? "").startsWith("Corrected automatic FX revaluation for "));
  const isAutomaticFx = isJournalTransfer();
  const mayCorrectFx =
    !props.crossCompanyPreview &&
    isAutomaticFx &&
    (hasRolePermission(props.user?.role, "company.admin") || hasRolePermission(props.user?.role, "company.owner"));
  const resolveEntryName = createEntryNameResolver(employees, ledgerAccounts, bankAccounts);
  const isInvoiceLike =
    selectedVoucher.voucherType === "Purchase" ||
    selectedVoucher.voucherType === "Sales" ||
    selectedVoucher.voucherType === "POS";
  const isSalesLike = selectedVoucher.voucherType === "Sales" || selectedVoucher.voucherType === "POS";
  const gcOwnerWithdrawalPresentation =
    selectedVoucher.voucherType === "Journal"
      ? projectGcOwnerWithdrawalForDisplay(props.viewVoucherEntries, props.entryBalances)
      : { entries: props.viewVoucherEntries, entryBalances: props.entryBalances };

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
          <PurchaseVoucherEntries
            viewVoucherEntries={props.viewVoucherEntries}
            purchaseOrderData={props.purchaseOrderData}
            readOnlyPreview={!!props.crossCompanyPreview}
            poSupplierBalance={props.poSupplierBalance}
            showAccountingEntries={
              (appMode === "properties" || company?.companyType === "properties") &&
              !hasRolePermission(props.user?.currentRole, "pos.terminal")
            }
            entryBalances={props.entryBalances}
            isPOSUser={isPOSUser}
            formatAmount={props.formatAmount}
            onOpenChange={props.onOpenChange}
            navigate={props.navigate}
          />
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
            {props.open && ownerNoteItems && (
              <VoucherNoteItems voucherType={selectedVoucher.voucherType} items={ownerNoteItems} />
            )}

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
            <div className="space-y-4">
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
            </div>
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
