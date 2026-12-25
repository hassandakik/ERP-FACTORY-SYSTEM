import { DaybookLinkedVoucherPreview } from "@/pages/daybook/DaybookVoucherPreview";
import {
  DaybookHeader,
  DaybookPage,
  DaybookResults,
  DaybookShowHiddenButton,
  DaybookTabs,
} from "@/components/daybook/DaybookFrame";
import { DAYBOOK_TABS } from "@/components/daybook/useDaybookTab";
import { PaginationBar } from "@/components/PaginationBar";
import { Button } from "@/components/ui/button";
import { DaybookOverview } from "./DaybookOverview";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Plus, LayoutList, Layers } from "lucide-react";
import type { DaybookUser } from "./types";
import { saveDaybookState } from "./state";
import { DaybookFilters } from "./DaybookFilters";
import { DaybookTable } from "./DaybookTable";
import { VoucherDetailsDialog } from "./VoucherDetailsDialog";
import { useDaybookModel } from "./DaybookModel";
import { RetailTransferVoucherDialog } from "./RetailTransferVoucherDialog";
import { RetailSupplierReceiptDialog } from "./RetailSupplierReceiptDetails";
import { DaybookColumnFilter } from "./DaybookColumnFilter";
import { daybookColumnFields } from "@shared/daybookColumnHeaders";
import { API } from "@/lib/api/endpoints";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export default function Daybook({ user }: { user?: DaybookUser | null } = {}) {
  const { t, tNode } = useModuleTranslation(daybookCatalog);
  const m = useDaybookModel({ user });
  const columnHeader = (field: (typeof daybookColumnFields)[number], surface: "desktop" | "mobile") => (
    <DaybookColumnFilter
      field={field}
      query={m.headerFilterQuery}
      queryUrl={m.daybookQueryUrl}
      onChange={m.setHeaderFilterQuery}
      surface={surface}
    />
  );

  const resolveDescription = () =>
    m.voucherToDelete?.retailTransferId
      ? "Delete this stock transfer and return all of its items to the original source? Linked accounting entries will be reversed. This cannot be undone."
      : m.voucherToDelete && m.linkedVoucherIds.has(m.voucherToDelete.id)
        ? "This is an intercompany import voucher. Deleting it removes every original PO and import voucher in BOTH companies and their linked container. No reversal voucher is created. Received stock, payments, revised charges or other dependencies will block deletion."
        : m.voucherToDelete?.optional &&
            m.voucherToDelete.voucherType === "Payment" &&
            m.voucherToDelete.sourceModule === "INTERCOMPANY_CONTAINER"
          ? "Remove this payment from Daybook only if its offload was permanently reversed? Accounting records will be preserved."
          : "This action cannot be undone.";
  return (
    <DaybookPage className="p-3 md:p-6">
      <DaybookHeader
        title={t("daybook.daybook")}
        subtitle={
          m.routineAccountingViewFiltered
            ? "Operational activity view"
            : "View all accounting transactions chronologically"
        }
        exportBusy={m.isExportingReport}
        exportOptions={[
          {
            id: "daybook-summary",
            label: "Summary",
            kind: "excel",
            onSelect: () => m.runDaybookExport(m.handleExportToExcel),
          },
          {
            id: "daybook-detail",
            label: "Detailed",
            kind: "excel",
            onSelect: () => m.runDaybookExport(m.handleExportDetailedToExcel),
          },
        ]}
      >
        {m.recordChanges.canCreate("POST", API.vouchers.root.path) && (
          <Button onClick={() => m.navigate(m.vouchersBase)} className="daybook-new-voucher gap-2">
            <Plus className="w-4 h-4" />
            {t("daybook.addVoucher")}
          </Button>
        )}
      </DaybookHeader>

      <DaybookLinkedVoucherPreview />
      <DaybookOverview stats={m.overviewStats} hideAmounts={m.hideAmounts} formatAmount={m.formatAmount} />

      <DaybookTabs value={m.activeDaybookTab} onValueChange={m.setActiveDaybookTab} tabs={DAYBOOK_TABS}>
        <DaybookFilters
          periodFilter={m.periodFilter}
          setPeriodFilter={m.setPeriodFilter}
          filters={m.filters}
          setFilters={m.setFilters}
          hasActiveFilters={m.hasActiveDaybookFilters}
          onResetFilters={m.resetDaybookFilters}
        />

        <DaybookResults
          description={t("daybook.allAccounting")}
          tools={
            <>
              <DaybookShowHiddenButton
                showHidden={m.showHidden}
                onToggle={() => m.setShowHidden(!m.showHidden)}
                hiddenCount={m.hiddenRowIds.size}
              />
              <div className="flex flex-wrap gap-1 sm:hidden" data-testid="daybook-mobile-column-filters">
                {columnHeader("date", "mobile")}
                {columnHeader("type", "mobile")}
                {columnHeader("description", "mobile")}
                {!m.hideAmounts && columnHeader("amount", "mobile")}
              </div>
              {m.headerFilterQuery && (
                <Button variant="ghost" size="sm" onClick={() => m.setHeaderFilterQuery("")}>
                  {t("daybook.clearColumnFilters")}
                </Button>
              )}
              <ToggleGroup aria-label={t("daybook.transactionLayout")}>
                <DetailedSection m={m} />
                <ToggleGroupItem
                  pressed={m.viewMode === "condensed"}
                  onClick={() => {
                    m.setViewMode("condensed");
                    saveDaybookState({ viewMode: "condensed" });
                  }}
                  data-testid="button-view-condensed"
                  data-remote-control-safe="true"
                  data-remote-control-action="toggle-view"
                >
                  <Layers className="w-4 h-4" />
                  {t("daybook.condensed")}
                </ToggleGroupItem>
              </ToggleGroup>
            </>
          }
          footer={
            m.viewMode === "detailed" ? (
              <PaginationBar
                page={m.voucherPageResponse?.page ?? m.voucherPage}
                totalPages={m.voucherPageResponse?.totalPages ?? 0}
                total={m.voucherPageResponse?.total ?? 0}
                pageSize={m.voucherPageResponse?.pageSize ?? m.VOUCHER_PAGE_SIZE}
                onPageChange={(nextPage) => {
                  m.setVoucherPage(nextPage);
                  m.setDaybookRowLimit(m.DAYBOOK_PAGE_SIZE);
                }}
                noun="transactions"
              />
            ) : (
              <span className="text-xs text-muted-foreground">
                {tNode("daybook.matchingTransactions", { count: m.visibleRows.length })}
              </span>
            )
          }
        >
          <DaybookTable
            displayedRows={m.displayedRows}
            visibleRows={m.visibleRows}
            offloadAlphabetical={m.filters.voucherType === "Offload"}
            viewMode={m.viewMode}
            selectedRowId={m.selectedRowId}
            setSelectedRowId={m.setSelectedRowId}
            hiddenRowIds={m.hiddenRowIds}
            setHiddenRowIds={m.setHiddenRowIds}
            showHidden={m.showHidden}
            expandedVoucherId={m.expandedVoucherId}
            setExpandedVoucherId={m.setExpandedVoucherId}
            expandedCondensedGroups={m.expandedCondensedGroups}
            setExpandedCondensedGroups={m.setExpandedCondensedGroups}
            hideAmounts={m.hideAmounts}
            accountNameCache={m.accountNameCache}
            expandedLoading={m.expandedLoading}
            expandedEntries={m.expandedEntries}
            formatAmount={m.formatAmount}
            formatTransactionAmount={m.formatTransactionAmount}
            formatDisplayDate={m.formatDisplayDate}
            formatDisplayTime={m.formatDisplayTime}
            handleView={m.handleView}
            handleEdit={m.handleEdit}
            handleDelete={(v) => {
              m.setVoucherToDelete(v);
              m.setDeleteDialogOpen(true);
            }}
            canEdit={m.canEdit}
            canDelete={m.canDelete}
            linkedVoucherIds={m.linkedVoucherIds}
            daybookRowLimit={m.daybookRowLimit}
            setDaybookRowLimit={m.setDaybookRowLimit}
            DAYBOOK_PAGE_SIZE={m.DAYBOOK_PAGE_SIZE}
            navigate={m.navigate}
            isLoading={m.isLoading}
            errorMessage={m.daybookErrorMessage}
            onRetry={() => void m.refetchVouchers()}
            columnHeaders={{
              date: columnHeader("date", "desktop"),
              type: columnHeader("type", "desktop"),
              description: columnHeader("description", "desktop"),
              amount: columnHeader("amount", "desktop"),
            }}
          />
        </DaybookResults>

        {m.retailTransfer && (
          <RetailTransferVoucherDialog
            key={m.retailTransfer.companyId + ":" + m.retailTransfer.id}
            companyId={m.retailTransfer.companyId}
            transferId={m.retailTransfer.id}
            initiallyEditing={m.retailTransfer.editing}
            canEdit={m.retailTransfer.canEdit}
            onClose={m.closeRetailTransfer}
          />
        )}

        {m.retailPurchase && (
          <RetailSupplierReceiptDialog
            key={m.retailPurchase.companyId + ":" + m.retailPurchase.id}
            companyId={m.retailPurchase.companyId}
            receiptId={m.retailPurchase.id}
            onClose={m.closeRetailPurchase}
          />
        )}

        <VoucherDetailsDialog
          open={m.viewDialogOpen}
          onOpenChange={m.setViewDialogOpen}
          selectedVoucher={m.selectedVoucher}
          viewEntriesLoading={m.viewEntriesLoading}
          viewVoucherEntries={m.viewVoucherEntries}
          isStockTransferVoucher={m.isStockTransferVoucher}
          voucherRevisions={m.voucherRevisions}
          revisionsLoading={m.revisionsLoading}
          revisionsError={m.revisionsError}
          revisionsErrorMessage={m.revisionsErrorDetail instanceof Error ? m.revisionsErrorDetail.message : undefined}
          retryVoucherRevisions={() => void m.retryVoucherRevisions()}
          formatAmount={m.formatAmount}
          formatDisplayDate={m.formatDisplayDate}
          formatDisplayTime={m.formatDisplayTime}
          cashAccountBalance={m.cashAccountBalance}
          entryBalances={m.entryBalances}
          purchaseOrderData={m.purchaseOrderData}
          poSupplierBalance={m.poSupplierBalance}
          selectedDialogRow={m.selectedDialogRow}
          setSelectedDialogRow={m.setSelectedDialogRow}
          viewProfitFilter={m.viewProfitFilter}
          setViewProfitFilter={m.setViewProfitFilter}
          user={user}
          handleEdit={m.handleEdit}
          canEdit={m.canEdit}
          navigate={m.navigate}
          employees={m.employees}
          ledgerAccounts={m.ledgerAccounts}
          bankAccounts={m.bankAccounts}
        />
      </DaybookTabs>
      <ConfirmDialog
        returnFocusOnCancel
        open={m.deleteDialogOpen}
        onOpenChange={m.setDeleteDialogOpen}
        title={m.voucherToDelete?.retailTransferId ? t("daybook.deleteStockTransfer") : t("daybook.deleteVoucher")}
        description={resolveDescription()}
        tone="destructive"
        confirmText="Delete"
        loading={m.deleteMutation.isPending}
        confirmDisabled={!m.voucherToDelete}
        onConfirm={async () => {
          if (m.voucherToDelete) await m.deleteMutation.mutateAsync(m.voucherToDelete.id);
        }}
      />
    </DaybookPage>
  );
}

function DetailedSection({ m }: { m: ReturnType<typeof useDaybookModel> }) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <ToggleGroupItem
      pressed={m.viewMode === "detailed"}
      onClick={() => {
        m.setViewMode("detailed");
        saveDaybookState({ viewMode: "detailed" });
      }}
      data-testid="button-view-detailed"
      data-remote-control-safe="true"
      data-remote-control-action="toggle-view"
    >
      <LayoutList className="w-4 h-4" />
      {t("daybook.detailed")}
    </ToggleGroupItem>
  );
}
