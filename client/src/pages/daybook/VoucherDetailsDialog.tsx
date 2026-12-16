/**
 * Voucher details dialog.
 *
 * Keeps its original import path and named export; the per-voucher-type bodies
 * now live under ./voucherdetailsdialog (purchase, sales/POS, ledger/stock and
 * revision history). This file owns only the dialog frame, the summary header,
 * the profit filter chips and the footer actions.
 */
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
import { SalesVoucherEntries } from "./voucherdetailsdialog/SalesVoucherEntries";
import { RetailSaleVoucherDetails, retailSaleIdFromVoucher } from "./voucherdetailsdialog/RetailSaleVoucherDetails";
import { RetailSupplierReceiptDetails, retailPurchaseIdFromVoucher } from "./RetailSupplierReceiptDetails";
import { LedgerVoucherEntries } from "./voucherdetailsdialog/LedgerVoucherEntries";
import { LocalVoucherNoteItems, VoucherNoteItems } from "./voucherdetailsdialog/VoucherNoteItems";
import { VoucherRevisionHistory } from "./voucherdetailsdialog/VoucherRevisionHistory";
import { InvoiceVoucherSummary } from "./InvoiceVoucherSummary";
import { VoucherDetailsDialogFooter } from "./VoucherDetailsDialogFooter";
import { projectGcOwnerWithdrawalForDisplay } from "./voucherGcOwnerWithdrawalDisplay";
import { API } from "@/lib/api/endpoints";

const PROFIT_FILTERS = ["all", "gain", "loss", "even"] as const;

export function VoucherDetailsDialog({
  open,
  onOpenChange,
  onCloseForFxCorrection,
  onFxCorrectionClosed,
  crossCompanyPreview,
  selectedVoucher,
  viewEntriesLoading,
  viewVoucherEntries,
  isStockTransferVoucher,
  voucherRevisions,
  revisionsLoading,
  revisionsError,
  revisionsErrorMessage,
  retryVoucherRevisions,
  formatAmount,
  formatDisplayDate,
  formatDisplayTime,
  cashAccountBalance,
  entryBalances,
  purchaseOrderData,
  poSupplierBalance,
  selectedDialogRow,
  setSelectedDialogRow,
  viewProfitFilter,
  setViewProfitFilter,
  user,
  handleEdit,
  canEdit,
  navigate,
  employees = [],
  ledgerAccounts = [],
  bankAccounts = [],
}: VoucherDetailsDialogProps) {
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
    enabled: !!selectedVoucher?.id && isStockTransferType && open && !crossCompanyPreview,
    staleTime: 30_000,
  });

  const transferDetail = crossCompanyPreview ? crossCompanyPreview.transferData : (voucherDetail?.transferData ?? null);

  if (!selectedVoucher) return null;

  const retailSaleId =
    !crossCompanyPreview && company?.companyType === "retail" ? retailSaleIdFromVoucher(selectedVoucher) : null;
  const isRetailSale = retailSaleId !== null && !!company;
  const retailPurchaseId =
    !crossCompanyPreview && company?.companyType === "retail" && !hasRolePermission(user?.role, "pos.terminal")
      ? retailPurchaseIdFromVoucher(selectedVoucher)
      : null;
  const localNote = !crossCompanyPreview && showVoucherNoteItems(company?.code, selectedVoucher.voucherType);
  const ownerNoteItems = crossCompanyPreview?.noteItems;
  const showNoteItems = localNote || ownerNoteItems !== undefined;
  // The writer historically used "for customer return" as a default in both directions.
  const description =
    showNoteItems &&
    selectedVoucher.voucherType === "Debit Note" &&
    selectedVoucher.description === "Debit Note for customer return"
      ? voucherNoteLabels.stockIssued[language]
      : selectedVoucher.description;
  const isPOSUser = !user || hasRolePermission(user?.role, "pos.terminal");
  const isJournalTransfer = () => (selectedVoucher.voucherType === "Journal" &&
    ((selectedVoucher.description ?? "").startsWith("Automatic FX revaluation (") ||
      (selectedVoucher.description ?? "").startsWith("Corrected automatic FX revaluation for ")));
  const isAutomaticFx =
    isJournalTransfer();
  const mayCorrectFx =
    !crossCompanyPreview &&
    isAutomaticFx &&
    (hasRolePermission(user?.role, "company.admin") || hasRolePermission(user?.role, "company.owner"));
  const resolveEntryName = createEntryNameResolver(employees, ledgerAccounts, bankAccounts);
  const isInvoiceLike =
    selectedVoucher.voucherType === "Purchase" ||
    selectedVoucher.voucherType === "Sales" ||
    selectedVoucher.voucherType === "POS";
  const isSalesLike = selectedVoucher.voucherType === "Sales" || selectedVoucher.voucherType === "POS";
  const gcOwnerWithdrawalPresentation =
    selectedVoucher.voucherType === "Journal"
      ? projectGcOwnerWithdrawalForDisplay(viewVoucherEntries, entryBalances)
      : { entries: viewVoucherEntries, entryBalances };

  const renderVoucherEntries = () => (viewEntriesLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden">
                  {selectedVoucher.voucherType === "Purchase" ? (
                    <PurchaseVoucherEntries
                      viewVoucherEntries={viewVoucherEntries}
                      purchaseOrderData={purchaseOrderData}
                      readOnlyPreview={!!crossCompanyPreview}
                      poSupplierBalance={poSupplierBalance}
                      showAccountingEntries={
                        (appMode === "properties" || company?.companyType === "properties") &&
                        !hasRolePermission(user?.currentRole, "pos.terminal")
                      }
                      entryBalances={entryBalances}
                      isPOSUser={isPOSUser}
                      formatAmount={formatAmount}
                      onOpenChange={onOpenChange}
                      navigate={navigate}
                    />
                  ) : isSalesLike ? (
                    renderSalesVoucherEntries(viewVoucherEntries, viewProfitFilter, isPOSUser, cashAccountBalance, entryBalances, selectedDialogRow, setSelectedDialogRow, formatAmount)
                  ) : (
                    <LedgerVoucherEntries
                      selectedVoucher={selectedVoucher}
                      viewVoucherEntries={gcOwnerWithdrawalPresentation.entries}
                      isPOSUser={isPOSUser}
                      isStockTransferType={isStockTransferType}
                      transferDetail={transferDetail}
                      cashAccountBalance={cashAccountBalance}
                      entryBalances={gcOwnerWithdrawalPresentation.entryBalances}
                      formatAmount={formatAmount}
                      resolveEntryName={resolveEntryName}
                      user={user}
                    />
                  )}
                </div>
              ));
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-full max-w-[95vw] md:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Voucher Details</DialogTitle>
            <DialogDescription>
              {selectedVoucher.voucherType === "Purchase"
                ? "View voucher information"
                : `${selectedVoucher.voucherNumber} — ${formatDisplayDate(selectedVoucher.voucherDate)}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {isInvoiceLike ? (
              <InvoiceVoucherSummary
                formatDisplayDate={formatDisplayDate}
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
                    {formatDisplayDate(selectedVoucher.createdAt)} {formatDisplayTime(selectedVoucher.createdAt)}
                  </p>
                </div>
              </div>
            )}

            {open && localNote && company && (
              <LocalVoucherNoteItems
                companyId={company.id}
                voucherId={selectedVoucher.id}
                voucherType={selectedVoucher.voucherType}
              />
            )}
            {open && ownerNoteItems && (
              <VoucherNoteItems voucherType={selectedVoucher.voucherType} items={ownerNoteItems} />
            )}

            {open && company && retailSaleId !== null && (
              <RetailSaleVoucherDetails
                key={`${company.id}:${selectedVoucher.id}`}
                companyId={company.id}
                voucherId={selectedVoucher.id}
                saleId={retailSaleId}
                currency={viewVoucherEntries.find((entry) => entry.transactionCurrency)?.transactionCurrency}
                locationName={selectedVoucher.locationName}
              />
            )}

            {open && company && retailPurchaseId !== null && (
              <RetailSupplierReceiptDetails
                key={`${company.id}:${retailPurchaseId}`}
                companyId={company.id}
                receiptId={retailPurchaseId}
                voucherId={selectedVoucher.id}
              />
            )}
            <div className="space-y-4">
              {renderVoucherDetailsDialogDiv(showNoteItems, language, isRetailSale, viewEntriesLoading, isSalesLike, isPOSUser, viewProfitFilter, setViewProfitFilter)}

              {renderVoucherEntries()}

              {!crossCompanyPreview && appMode === "erp" && <VoucherCostCenters voucherId={selectedVoucher.id} />}

              {isStockTransferVoucher && (
                <VoucherRevisionHistory
                  voucherRevisions={voucherRevisions}
                  revisionsLoading={revisionsLoading}
                  revisionsError={revisionsError}
                  revisionsErrorMessage={revisionsErrorMessage}
                  retryVoucherRevisions={retryVoucherRevisions}
                />
              )}
            </div>
          </div>

          {crossCompanyPreview && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={crossCompanyPreview.onOpenOwnerDaybook}>
                Open in owner’s Daybook
              </Button>
            </div>
          )}
          <VoucherDetailsDialogFooter
            onOpenChange={onOpenChange}
            mayCorrectFx={mayCorrectFx}
            startFxCorrection={() => {
              if (onCloseForFxCorrection) onCloseForFxCorrection();
              else onOpenChange(false);
              setCorrectFxOpen(true);
            }}
            isAutomaticFx={isAutomaticFx}
            canEdit={canEdit}
            selectedVoucher={selectedVoucher}
            purchaseOrderData={purchaseOrderData}
            navigate={navigate}
            handleEdit={handleEdit}
          />
        </DialogContent>
      </Dialog>
      {mayCorrectFx && (
        <FxRevaluationCorrectionDialog
          open={correctFxOpen}
          onOpenChange={(open) => {
            setCorrectFxOpen(open);
            if (!open) onFxCorrectionClosed?.();
          }}
          voucher={selectedVoucher}
          sameDateByDefault={company?.code === "ZM"}
        />
      )}
    </>
  );
}

function renderSalesVoucherEntries(
  viewVoucherEntries: import("./types").ViewVoucherEntry[],
  viewProfitFilter: "all" | "gain" | "loss" | "even",
  isPOSUser: boolean,
  cashAccountBalance: string,
  entryBalances: Record<number, string>,
  selectedDialogRow: number | null,
  setSelectedDialogRow: VoucherDetailsDialogProps["setSelectedDialogRow"],
  formatAmount: VoucherDetailsDialogProps["formatAmount"]
) {
  return (
    <SalesVoucherEntries
      viewVoucherEntries={viewVoucherEntries}
      viewProfitFilter={viewProfitFilter}
      isPOSUser={isPOSUser}
      cashAccountBalance={cashAccountBalance}
      entryBalances={entryBalances}
      selectedDialogRow={selectedDialogRow}
      setSelectedDialogRow={setSelectedDialogRow}
      formatAmount={formatAmount}
    />
  );
}

function renderVoucherDetailsDialogDiv(
  showNoteItems: boolean,
  language: "en" | "ar" | "fr",
  isRetailSale: boolean,
  viewEntriesLoading: boolean,
  isSalesLike: boolean,
  isPOSUser: boolean,
  viewProfitFilter: VoucherDetailsDialogProps["viewProfitFilter"],
  setViewProfitFilter: (v: "all" | "gain" | "loss" | "even") => void
) {
  return (
    <div className="flex items-center justify-between">
      <h3 className="font-semibold text-lg flex items-center gap-2">
        {showNoteItems ? voucherNoteLabels.accounting[language] : isRetailSale ? "Accounting entries" : "Entries"}
        {viewEntriesLoading && <Skeleton className="h-4 w-4 rounded-full" />}
      </h3>
      {isSalesLike && !isPOSUser && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Filter:</span>
          <div className="flex items-center gap-1 p-1 bg-muted/50 rounded-lg">
            {PROFIT_FILTERS.map((filter) => (
              <Button
                key={filter}
                variant={viewProfitFilter === filter ? "secondary" : "ghost"}
                size="sm"
                className="h-7 text-xs px-2.5 capitalize"
                onClick={() => setViewProfitFilter(filter)}
              >
                {filter}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
