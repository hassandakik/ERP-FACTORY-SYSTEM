/** Ways a statement leaves the screen: Excel, PDF and the WhatsApp statement. */
import { normalizeWhatsAppStatementAccountType } from "@shared/whatsappStatementAccountType";
import { useToast } from "@/hooks/use-toast";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { accountsText as t } from "@/i18n/catalog/accounts";
import type { AccountStatementPeriod, AccountStatementViewProps } from "./AccountStatementViewTypes";
import { fxEurStatementUrl } from "./FxAgentEurStatement";
import type { useAccountStatementViewOptions } from "./useAccountStatementViewOptions";

/** Account types whose name differs from, or is accepted by, the Excel export. */
const EXCEL_ACCOUNT_TYPES: Record<string, string> = {
  ledger: "ledger",
  bank: "bank",
  "bank-account": "bank",
  supplier: "supplier",
  employee: "employee",
};

export function useAccountStatementSharing({
  buildPdfUrl,
  canUseWhatsApp,
  downloadStatementExcel,
  eurWalletId,
  isEurTab,
  openWaRuleDialog,
  periodFilter,
  selectedAccount,
  sendWaStatementMutation,
  waRule,
}: Pick<ReturnType<typeof useAccountStatementViewOptions>, "buildPdfUrl" | "downloadStatementExcel" | "isEurTab"> &
  Pick<AccountStatementPeriod, "periodFilter"> &
  Pick<AccountStatementViewProps, "openWaRuleDialog" | "selectedAccount" | "sendWaStatementMutation" | "waRule"> & {
    /** The wallet whose euro statement is on screen, if any. */
    eurWalletId: ReturnType<typeof useAccountStatementViewOptions>["fxWalletId"];
    canUseWhatsApp: boolean;
  }) {
  const { toast } = useToast();
  const exportExcel = () => {
    if (eurWalletId) {
      void downloadStatementExcel(
        fxEurStatementUrl(eurWalletId, periodFilter, ".xlsx"),
        `account statement EUR ${selectedAccount.name}`
      );
      return;
    }
    const serverType = EXCEL_ACCOUNT_TYPES[selectedAccount.type] || "ledger";
    const params = new URLSearchParams({ accountType: serverType, accountId: String(selectedAccount.accountId) });
    if (periodFilter?.fromDate) params.set("startDate", periodFilter.fromDate);
    if (periodFilter?.toDate) params.set("endDate", periodFilter.toDate);
    void downloadStatementExcel(
      erpEndpoints.accountStatementExcel(params),
      `account statement ${selectedAccount.name}`
    );
  };
  const sendWaStatement = () => {
    sendWaStatementMutation.mutate({
      accountId: selectedAccount.accountId,
      startDate: periodFilter.fromDate || null,
      endDate: periodFilter.toDate || null,
    });
  };
  const openPdf = async (lang: "en" | "fr" | "ar") => {
    const url = buildPdfUrl(lang);
    if (!url) return;
    try {
      await downloadFromUrl(url, {
        fileName: exportFileName(`account statement ${selectedAccount.name} ${isEurTab ? "EUR" : lang}`, "pdf", {
          from: periodFilter?.fromDate,
          to: periodFilter?.toDate,
        }),
      });
    } catch (error) {
      toast({
        title: t("accounts.exportFailed"),
        description: error instanceof Error ? error.message : t("accounts.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  // Rule changes and statement sends are business writes; read-only roles do not see them.
  const showWhatsApp = canUseWhatsApp && !!normalizeWhatsAppStatementAccountType(selectedAccount.type);

  return {
    exportExcel,
    openPdf,
    whatsApp: { openWaRuleDialog, waRule, sendWaStatement, sendWaStatementMutation, showWhatsApp },
  };
}
