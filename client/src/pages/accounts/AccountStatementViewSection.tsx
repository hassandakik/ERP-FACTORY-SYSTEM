import type { Dispatch, SetStateAction } from "react";
// Extracted from ./AccountStatementView.tsx to keep that module under the source-size cap.
import {
  ChevronRight,
  Clock,
  FileDown,
  FileSpreadsheet,
  Landmark,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PropertiesWhatsAppStatement } from "./PropertiesWhatsAppStatement";
import { FxAgentNativeBalance } from "./FxAgentNativeBalance";
import { drCrClass } from "@/lib/formatNumber";
import { useAccountStatementViewState } from "./useAccountStatementViewState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog, accountsText, AccountsMessage } from "@/i18n/catalog/accounts";

function CompactStatementBalance({
  balSide,
  displayClosingBalance,
  formatAmount,
  nativeWallet,
  showNativeBalance,
}: Pick<
  ReturnType<typeof useAccountStatementViewState>,
  "balSide" | "displayClosingBalance" | "formatAmount" | "nativeWallet" | "showNativeBalance"
>) {
  return showNativeBalance && nativeWallet ? (
    <FxAgentNativeBalance wallet={nativeWallet} />
  ) : (
    <span className={`text-sm font-mono tabular-nums shrink-0 ${drCrClass(balSide(displayClosingBalance))}`}>
      {formatAmount(Math.abs(displayClosingBalance))}
      <span className="ms-1 text-[11px] opacity-70">{balSide(displayClosingBalance)}</span>
    </span>
  );
}

export function AccountStatementViewSection({
  appMode,
  balSide,
  canChangeExistingRecords,
  destinationSelect,
  displayClosingBalance,
  exportExcel,
  formatAmount,
  hideBalances,
  isEurTab,
  ledgerCompanyLabel,
  nativeWallet,
  onClose,
  openPdf,
  pdfLang,
  selectedAccount,
  selectedVoucherIds,
  setPdfLang,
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
  | "destinationSelect"
  | "displayClosingBalance"
  | "exportExcel"
  | "formatAmount"
  | "hideBalances"
  | "isEurTab"
  | "ledgerCompanyLabel"
  | "nativeWallet"
  | "onClose"
  | "openPdf"
  | "pdfLang"
  | "selectedAccount"
  | "selectedVoucherIds"
  | "setPdfLang"
  | "setShowBulkDeleteConfirm"
  | "setShowDeletedVouchers"
  | "showDeletedVouchers"
  | "showNativeBalance"
  | "period"
  | "whatsApp"
>) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const renderMessageCircle = () =>
    showWhatsApp && (
      <>
        <Button
          size="icon"
          variant="ghost"
          onClick={openWaRuleDialog}
          title={t("accounts.configureWhatsappRule")}
          data-testid="button-wa-rule"
        >
          <MessageCircle className={`h-4 w-4 ${waRule?.enabled ? "text-success-soft-foreground" : ""}`} />
        </Button>
        {!isEurTab && waRule?.enabled && (
          <Button
            size="icon"
            variant="ghost"
            disabled={sendWaStatementMutation.isPending}
            onClick={sendWaStatement}
            title={t("accounts.sendStatementViaWhatsapp")}
            data-testid="button-wa-send"
          >
            {sendWaStatementMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4 text-success-soft-foreground" />
            )}
          </Button>
        )}
      </>
    );
  return (
    <div className="account-ledger-desktop-header">
      <nav className="account-ledger-breadcrumb" aria-label={t("accounts.breadcrumb")}>
        <span>{ledgerCompanyLabel}</span>
        <ChevronRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden="true" />
        <span>{t("accounts.accounts2")}</span>
        <ChevronRight className="h-3 w-3 rtl:-scale-x-100" aria-hidden="true" />
        <strong>{t("accounts.ledger")}</strong>
      </nav>
      {/* Compact account info bar */}
      <div className="account-ledger-account-bar">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="text-xs text-muted-foreground shrink-0">{t("accounts.account")}</span>
          <span className="font-semibold truncate max-w-[240px]">{selectedAccount?.name}</span>
          {selectedAccount?.accountId && (
            <span className="font-mono text-xs text-muted-foreground shrink-0">#{selectedAccount.accountId}</span>
          )}
          {!hideBalances && (
            <>
              <span className="text-muted-foreground text-xs shrink-0">|</span>
              <CompactStatementBalance
                balSide={balSide}
                displayClosingBalance={displayClosingBalance}
                formatAmount={formatAmount}
                nativeWallet={nativeWallet}
                showNativeBalance={showNativeBalance}
              />
            </>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {renderMessageCircle()}
          {appMode === "properties" && selectedAccount.type === "ledger" && canChangeExistingRecords && !isEurTab && (
            <PropertiesWhatsAppStatement
              key={selectedAccount.accountId}
              accountId={selectedAccount.accountId}
              accountName={selectedAccount.name}
              fromDate={periodFilter.fromDate}
              toDate={periodFilter.toDate}
            />
          )}
          {selectedAccount &&
            ["ledger", "bank-account", "bank", "supplier", "employee"].includes(selectedAccount.type) &&
            renderExportButton(isEurTab, exportExcel)}
          {/* Language selection applies to the historical USD PDF only. */}
          {!isEurTab && (
            <div className="flex items-center rounded-sm border text-[11px] font-semibold overflow-hidden">
              {(["en", "fr", "ar"] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => setPdfLang(l)}
                  data-testid={`button-lang-${l}`}
                  className={`px-1.5 py-0.5 leading-none transition-colors ${pdfLang === l ? "bg-primary text-primary-foreground" : "hover:bg-muted text-muted-foreground"}`}
                >
                  {l === "en" ? "EN" : l === "fr" ? "FR" : "عر"}
                </button>
              ))}
            </div>
          )}
          {/* PDF download */}
          <Button
            size="icon"
            variant="ghost"
            title={isEurTab ? t("accounts.downloadEurPdfStatement") : t("accounts.downloadPdfStatement")}
            aria-label={isEurTab ? t("accounts.exportPdfEur") : t("accounts.exportPdf2")}
            data-testid="button-pdf-download"
            onClick={voidAsync(() => openPdf(pdfLang))}
          >
            <FileDown className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={onClose}
            title={t("accounts.close")}
            data-testid="button-close-ledger"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {/* Ledger heading + filters */}
      <div className="account-ledger-heading-row">
        <div className="account-ledger-heading-title">
          <div className="account-ledger-heading-icon">
            <Landmark className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="account-ledger-subtitle">
              {tNode("accounts.accountStatement", { accountId: selectedAccount.accountId })}
            </p>
            <h3>{tNode("accounts.ledger2", { name: selectedAccount?.name })}</h3>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!isEurTab && canChangeExistingRecords && selectedVoucherIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setShowBulkDeleteConfirm(true)}
              data-testid="button-bulk-delete"
            >
              <Trash2 className="h-4 w-4 me-1" /> {tNode("accounts.deleteSelected", { size: selectedVoucherIds.size })}
            </Button>
          )}
          <ReportPeriodFilter
            jumpMode="day"
            scopeKey={`${selectedAccount.type}:${selectedAccount.accountId}:${isEurTab}`}
            onNavigate={onPeriodNavigate}
            value={periodFilter}
            onChange={setPeriodFilter}
          />
          {destinationSelect}
          {renderDeletedToggle(isEurTab, showDeletedVouchers, setShowDeletedVouchers)}
        </div>
      </div>
    </div>
  );
}

function renderDeletedToggle(
  isEurTab: boolean,
  showDeletedVouchers: boolean,
  setShowDeletedVouchers: Dispatch<SetStateAction<boolean>>
) {
  return (
    !isEurTab && (
      <Button
        variant={showDeletedVouchers ? "secondary" : "outline"}
        size="sm"
        onClick={() => setShowDeletedVouchers((p: boolean) => !p)}
        data-testid="button-show-deleted"
      >
        <Clock className="h-4 w-4 me-1" />
        {showDeletedVouchers ? (
          <AccountsMessage k="accounts.hideDeleted" />
        ) : (
          <AccountsMessage k="accounts.showDeleted" />
        )}
      </Button>
    )
  );
}

function renderExportButton(isEurTab: boolean, exportExcel: () => void) {
  return (
    <Button
      size="icon"
      variant="ghost"
      title={
        isEurTab ? accountsText("accounts.exportEurExcelStatement") : accountsText("accounts.exportExcelStatement")
      }
      aria-label={isEurTab ? accountsText("accounts.exportExcelEur") : accountsText("accounts.exportExcel")}
      data-testid="button-export-excel"
      onClick={exportExcel}
    >
      <FileSpreadsheet className="h-4 w-4 text-success-soft-foreground" />
    </Button>
  );
}
