// Extracted from ./Vouchers.tsx
import { PaymentVoucherTab } from "@/components/vouchers/PaymentVoucherTab";
import { ReceiptVoucherTab } from "@/components/vouchers/ReceiptVoucherTab";
import { CreditNoteTab } from "@/components/vouchers/CreditNoteTab";
import StockTransferOrder from "@/pages/StockTransferOrder.tsx";
import { StockTransferForm } from "@/pages/vouchers/StockTransferForm";
import { StockAdjustmentForm } from "@/pages/vouchers/StockAdjustmentForm";
import { JournalForm } from "@/pages/vouchers/JournalForm";
import { VoucherDesktopNav } from "@/pages/vouchers/VoucherTabNav";
import { PaymentDraftAndRateBar } from "@/pages/vouchers/PaymentDraftAndRateBar";
import type { useVouchersModel } from "./VouchersModel";
import type { AuthMe } from "@shared/apiTypes";

export function VouchersWorkspace({
  m,
  posUser,
}: {
  m: ReturnType<typeof useVouchersModel>;
  posUser: Pick<AuthMe, "assignedLocationId"> | null | undefined;
}) {
  return (
    <div className="flex gap-5">
      {!m.isPOS && (
        <VoucherDesktopNav
          visibleSidebarGroups={m.visibleSidebarGroups}
          activeTab={m.activeTab}
          setActiveTab={(tab) => m.setActiveTab(tab as typeof m.activeTab)}
        />
      )}

      <div className="flex-1 min-w-0">
        {!m.isPOS && m.isFactoryMode && m.visibleVoucherTabs.length === 0 && (
          <div className="rounded-md border p-6 text-sm text-muted-foreground">
            No Voucher tabs are available for this user.
          </div>
        )}
        {!m.isPOS && m.canShowVoucherTab("payment") && m.activeTab === "payment" && (
          <div className="space-y-4">
            {m.normalIntercompany.details}
            <PaymentDraftAndRateBar
              draftAge={m.hasPaymentDraft && !m.voucherIdToEdit ? m.paymentDraftAge : null}
              draftLabel="Unsaved payment draft found"
              onRestoreDraft={m.restorePaymentDraft}
              onDiscardDraft={m.discardPaymentDraft}
              selectedCurrency={m.paymentPostingCurrency}
              transactionRate={m.paymentPostingCurrency === "ZMW" ? m.paymentPostingRate : m.transactionRate}
              setTransactionRate={m.setTransactionRate}
            />
            <PaymentVoucherTab
              form={m.form}
              fieldArray={m.fieldArray}
              entries={m.entries}
              total={m.total}
              paymentAccountId={m.paymentAccountId}
              paymentAccountType={m.paymentAccountType}
              paymentAccountName={m.paymentAccountName}
              accountBalance={m.accountBalance}
              accountCurrencyBalances={m.accountCurrencyBalances}
              allAccounts={m.allAccounts}
              payFromAccounts={m.paymentPayFromAccounts}
              sidebarAccounts={m.sidebarAccounts}
              isEditMode={!!m.voucherIdToEdit}
              filteredSidebarAccounts={m.filteredSidebarAccounts}
              sidebarSearchValue={m.sidebarSearchValue}
              setSidebarSearchValue={m.setSidebarSearchValue}
              sidebarHighlightedIndex={m.sidebarHighlightedIndex}
              setSidebarHighlightedIndex={m.setSidebarHighlightedIndex}
              selectedAccountId={m.selectedAccountId}
              selectedAccountType={m.selectedAccountType}
              handleSidebarAccountSelect={m.handleSidebarAccountSelect}
              handleAmountCommit={m.handleAmountCommit}
              handlePrint={m.handlePrint}
              handleExportVoucher={m.handleExportVoucher}
              onSubmit={m.onSubmit}
              activeTab="payment"
              activeRowIndex={m.activeRowIndex}
              setActiveRowIndex={m.setActiveRowIndex}
              onCreateAccount={() => m.handleOpenCreateAccountModal("payment", m.activeRowIndex ?? undefined)}
              isFactoryCompany={m.isFactoryCompany}
              onAutoCreateAccount={m.handleAutoCreateAccount}
              isAutoCreating={m.isAutoCreating}
              originalTotal={m.originalTotal}
              isPending={m.saveMutation.isPending}
              fxWallet={m.selectedFxWallet}
              fxWalletsLoading={m.fxWalletsLoading && m.isFactoryMode}
              fxPaymentRate={m.fxPaymentRate}
              onFxPaymentRateChange={m.setFxPaymentRate}
              fxPayoutCurrency={m.fxPayoutCurrency}
              fxSupplierEurBalance={m.fxSupplierId ? m.fxSupplierEurBalance : null}
              fxSupplierEurBasis={m.fxSupplierEurBasis}
              fxSupplierBalanceLoading={m.fxSupplierBalanceLoading}
              onFxPayoutCurrencyChange={m.changeFxPayoutCurrency}
              voucherNumber={m.voucherToEdit?.voucherNumber}
              onAccountPickerOpen={() => m.setAccountPickersNeeded(true)}
              onAccountSearchChange={m.setLiveAccountSearch}
              effectiveDate={m.voucherEffectiveDate}
              onEffectiveDateChange={m.setVoucherEffectiveDate}
            />
          </div>
        )}

        {!m.isPOS && m.canShowVoucherTab("receipt") && m.activeTab === "receipt" && (
          <div className="space-y-4">
            {m.normalIntercompany.details}
            <PaymentDraftAndRateBar
              draftAge={m.hasPaymentDraft && !m.voucherIdToEdit ? m.paymentDraftAge : null}
              draftLabel="Unsaved receipt draft found"
              onRestoreDraft={m.restorePaymentDraft}
              onDiscardDraft={m.discardPaymentDraft}
              selectedCurrency={m.selectedCurrency}
              transactionRate={m.transactionRate}
              setTransactionRate={m.setTransactionRate}
            />
            <ReceiptVoucherTab
              form={m.form}
              fieldArray={m.fieldArray}
              entries={m.entries}
              total={m.total}
              paymentAccountId={m.paymentAccountId}
              paymentAccountType={m.paymentAccountType}
              paymentAccountName={m.paymentAccountName}
              accountBalance={m.accountBalance}
              accountCurrencyBalances={m.accountCurrencyBalances}
              allAccounts={m.allAccounts}
              payFromAccounts={m.payFromAccounts}
              sidebarAccounts={m.sidebarAccounts}
              isEditMode={!!m.voucherIdToEdit}
              filteredSidebarAccounts={m.filteredSidebarAccounts}
              sidebarSearchValue={m.sidebarSearchValue}
              setSidebarSearchValue={m.setSidebarSearchValue}
              sidebarHighlightedIndex={m.sidebarHighlightedIndex}
              setSidebarHighlightedIndex={m.setSidebarHighlightedIndex}
              selectedAccountId={m.selectedAccountId}
              selectedAccountType={m.selectedAccountType}
              handleSidebarAccountSelect={m.handleSidebarAccountSelect}
              handleAmountCommit={m.handleAmountCommit}
              handlePrint={m.handlePrint}
              handleExportVoucher={m.handleExportVoucher}
              onSubmit={m.onSubmit}
              activeTab="receipt"
              activeRowIndex={m.activeRowIndex}
              setActiveRowIndex={m.setActiveRowIndex}
              onCreateAccount={() => m.handleOpenCreateAccountModal("receipt", m.activeRowIndex ?? undefined)}
              isFactoryCompany={m.isFactoryCompany}
              onAutoCreateAccount={m.handleAutoCreateAccount}
              isAutoCreating={m.isAutoCreating}
              originalTotal={m.originalTotal}
              isPending={m.saveMutation.isPending}
              voucherNumber={m.voucherToEdit?.voucherNumber}
              onAccountPickerOpen={() => m.setAccountPickersNeeded(true)}
              onAccountSearchChange={m.setLiveAccountSearch}
              effectiveDate={m.voucherEffectiveDate}
              onEffectiveDateChange={m.setVoucherEffectiveDate}
            />
          </div>
        )}

        {!m.isPOS && m.canShowVoucherTab("journal") && m.activeTab === "journal" && (
          <JournalForm voucherIdToEdit={m.voucherIdToEdit} isPOS={m.isPOS} />
        )}

        {(m.isPOS || (m.canShowVoucherTab("transfer") && m.activeTab === "transfer")) && (
          <StockTransferForm voucherIdToEdit={m.voucherIdToEdit} isPOS={m.isPOS} posUser={posUser ?? undefined} />
        )}

        {!m.isPOS && m.canShowVoucherTab("adjustment") && m.activeTab === "adjustment" && (
          <StockAdjustmentForm voucherIdToEdit={m.voucherIdToEdit} isPOS={m.isPOS} />
        )}

        {!m.isPOS && m.canShowVoucherTab("creditnote") && m.activeTab === "creditnote" && (
          <div className="space-y-4">
            <CreditNoteTab
              allAccounts={m.allAccounts}
              editVoucherId={m.activeTab === "creditnote" ? m.editVoucherId : null}
            />
          </div>
        )}

        {!m.isPOS && m.canShowVoucherTab("transferorder") && m.activeTab === "transferorder" && (
          <StockTransferOrder
            onSwitchToNormalView={() => {
              m.setActiveTab("transfer");
              if (m.voucherIdToEdit) {
                m.setLocation(`/vouchers?edit=${m.voucherIdToEdit}&tab=transfer`);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
