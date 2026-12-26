// Extracted from ./AccountStatementView.tsx to keep that module under the source-size cap.
import { ArrowLeft, Clock, FileDown, FileSpreadsheet, MessageCircle, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PropertiesWhatsAppStatement } from "./PropertiesWhatsAppStatement";
import { FxAgentNativeBalance } from "./FxAgentNativeBalance";
import { ErpMobileActionsMenu } from "@/components/ui/erp-mobile-records";
import { drCrClass } from "@/lib/formatNumber";
import { useAccountStatementViewState } from "./useAccountStatementViewState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog, accountsText } from "@/i18n/catalog/accounts";

type StatementBalanceProps = Pick<
  ReturnType<typeof useAccountStatementViewState>,
  "balSide" | "displayClosingBalance" | "formatAmount" | "nativeWallet" | "showNativeBalance"
>;

function PhoneStatementBalance({
  balSide,
  displayClosingBalance,
  formatAmount,
  nativeWallet,
  showNativeBalance,
}: StatementBalanceProps) {
  return showNativeBalance && nativeWallet ? (
    <div className="mt-2">
      <FxAgentNativeBalance wallet={nativeWallet} />
    </div>
  ) : (
    <p
      className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${drCrClass(balSide(displayClosingBalance))}`}
      dir="ltr"
      style={{ textAlign: "start" }}
    >
      {formatAmount(Math.abs(displayClosingBalance))}
      <span className="ms-1 text-sm font-normal opacity-70">{balSide(displayClosingBalance)}</span>
    </p>
  );
}

export function AccountStatementViewAccountStatementPhoneHeader({
  appMode,
  balSide,
  canChangeExistingRecords,
  canExportExcel,
  destinationSelect,
  displayClosingBalance,
  exportExcel,
  formatAmount,
  hideBalances,
  isEurTab,
  nativeWallet,
  onClose,
  openPdf,
  phonePdfLanguage,
  selectedAccount,
  selectedVoucherIds,
  setShowBulkDeleteConfirm,
  setShowDeletedVouchers,
  showDeletedVouchers,
  showNativeBalance,
  period: { periodFilter, setPeriodFilter, onPeriodNavigate },
  whatsApp: { openWaRuleDialog, waRule, sendWaStatement, sendWaStatementMutation, showWhatsApp },
}: Pick<
  ReturnType<typeof useAccountStatementViewState>,
  | "appMode"
  | "balSide"
  | "canChangeExistingRecords"
  | "canExportExcel"
  | "destinationSelect"
  | "displayClosingBalance"
  | "exportExcel"
  | "formatAmount"
  | "hideBalances"
  | "isEurTab"
  | "nativeWallet"
  | "onClose"
  | "openPdf"
  | "phonePdfLanguage"
  | "selectedAccount"
  | "selectedVoucherIds"
  | "setShowBulkDeleteConfirm"
  | "setShowDeletedVouchers"
  | "showDeletedVouchers"
  | "showNativeBalance"
  | "period"
  | "whatsApp"
>) {
  const { t } = useModuleTranslation(accountsCatalog);
  const renderPropertyActions = () =>
    appMode === "properties" &&
    selectedAccount.type === "ledger" &&
    canChangeExistingRecords &&
    !isEurTab && (
      <PropertiesWhatsAppStatement
        key={selectedAccount.accountId}
        accountId={selectedAccount.accountId}
        accountName={selectedAccount.name}
        fromDate={periodFilter.fromDate}
        toDate={periodFilter.toDate}
        compact
      />
    );
  const renderFileDown = () => (
    <div className="mt-3 grid grid-cols-2 gap-2 *:min-h-11" data-testid="account-statement-phone-actions">
      <Button
        type="button"
        variant="outline"
        className={showWhatsApp && waRule?.enabled && !isEurTab ? undefined : "col-span-2"}
        onClick={voidAsync(() => openPdf(phonePdfLanguage))}
        data-testid="button-pdf-phone"
      >
        <FileDown className="me-2 h-4 w-4" aria-hidden="true" />
        {isEurTab ? t("accounts.eurPdf") : "PDF"}
      </Button>
      {!isEurTab && showWhatsApp && waRule?.enabled && (
        <Button
          type="button"
          variant="outline"
          onClick={sendWaStatement}
          disabled={sendWaStatementMutation.isPending}
          data-testid="button-wa-send-phone"
        >
          <Send className="me-2 h-4 w-4" aria-hidden="true" />
          {t("accounts.whatsapp")}
        </Button>
      )}
    </div>
  );
  return (
    <div className="space-y-3" data-testid="account-statement-phone-header">
      <div className="rounded-lg border bg-card p-3">
        <div className="flex items-start gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label={t("accounts.backToAccounts")}
            data-testid="button-close-ledger"
            className="-ms-1 shrink-0"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="wrap-break-word text-base font-semibold leading-snug">{selectedAccount?.name}</p>
            {selectedAccount?.accountId && (
              <p className="font-mono text-xs text-muted-foreground">#{selectedAccount.accountId}</p>
            )}
          </div>
          {renderPropertyActions()}
          <ErpMobileActionsMenu
            iconOnly
            data-testid="button-statement-actions"
            actions={[
              showWhatsApp && {
                label: t("accounts.whatsappRule"),
                icon: MessageCircle,
                onSelect: openWaRuleDialog,
                testId: "button-wa-rule",
              },
              !isEurTab &&
                showWhatsApp &&
                waRule?.enabled && {
                  label: t("accounts.sendStatementViaWhatsapp"),
                  icon: Send,
                  disabled: sendWaStatementMutation.isPending,
                  onSelect: sendWaStatement,
                  testId: "button-wa-send",
                },
              canExportExcel && {
                label: t("accounts.exportExcel"),
                icon: FileSpreadsheet,
                onSelect: exportExcel,
                separated: true,
                testId: "button-export-excel",
              },
              {
                label: isEurTab ? t("accounts.exportPdfEur") : t("accounts.exportPdfEnglish"),
                icon: FileDown,
                onSelect: () => void openPdf("en"),
                testId: "button-pdf-en",
              },
              !isEurTab && {
                label: t("accounts.exportPdfFranAis"),
                icon: FileDown,
                onSelect: () => void openPdf("fr"),
                testId: "button-pdf-fr",
              },
              !isEurTab && {
                label: t("accounts.exportPdf"),
                icon: FileDown,
                onSelect: () => void openPdf("ar"),
                testId: "button-pdf-ar",
              },
              !isEurTab && {
                label: showDeletedVouchers ? t("accounts.hideDeleted") : t("accounts.showDeleted"),
                icon: Clock,
                onSelect: () => setShowDeletedVouchers((p: boolean) => !p),
                separated: true,
                testId: "button-show-deleted",
              },
              renderEuroActions(isEurTab, canChangeExistingRecords, selectedVoucherIds, setShowBulkDeleteConfirm),
            ]}
          />
        </div>
        {!hideBalances && (
          <PhoneStatementBalance
            balSide={balSide}
            displayClosingBalance={displayClosingBalance}
            formatAmount={formatAmount}
            nativeWallet={nativeWallet}
            showNativeBalance={showNativeBalance}
          />
        )}
        {/* The everyday actions stay one tap away; exports in other languages, WhatsApp
                settings and deleted-voucher controls remain in the Actions menu. */}
        {renderFileDown()}
      </div>
      <div className="*:w-full">
        <ReportPeriodFilter
          jumpMode="day"
          scopeKey={`${selectedAccount.type}:${selectedAccount.accountId}:${isEurTab}`}
          onNavigate={onPeriodNavigate}
          value={periodFilter}
          onChange={setPeriodFilter}
        />
        {destinationSelect}
      </div>
    </div>
  );
}
function renderEuroActions(
  isEurTab: boolean,
  canChangeExistingRecords: boolean,
  selectedVoucherIds: Set<number>,
  setShowBulkDeleteConfirm: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    !isEurTab &&
    canChangeExistingRecords &&
    selectedVoucherIds.size > 0 && {
      label: accountsText("accounts.deleteSelected", { size: selectedVoucherIds.size }),
      icon: Trash2,
      destructive: true,
      onSelect: () => setShowBulkDeleteConfirm(true),
      testId: "button-bulk-delete",
    }
  );
}
