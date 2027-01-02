import { Link } from "wouter";
import { CreateAccountModal } from "@/components/vouchers/CreateAccountModal";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { ArrowRightLeft } from "lucide-react";
import type { VouchersProps, VoucherTab } from "./vouchersPageSupport";
import { PrintTemplate } from "@/components/vouchers/PrintTemplate";
import { VoucherDesktopNav, VoucherMobileTabs } from "@/pages/vouchers/VoucherTabNav";

import { ErrorState } from "@/components/ui/page-state";
import { VouchersWorkspace } from "./VouchersWorkspace";
import { useVoucherWorkspaceShell, type VoucherWorkspaceShell } from "@/pages/vouchers/useVoucherWorkspaceShell";
import { usePaymentReceiptEditor } from "@/pages/vouchers/usePaymentReceiptEditor";
import { VoucherWhatsAppPromptDialog } from "@/pages/vouchers/VoucherWhatsAppPromptDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export default function Vouchers({ posUser }: VouchersProps = {}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const m = useVoucherWorkspaceShell(posUser);
  const editor = usePaymentReceiptEditor(m);
  return (
    <div className="min-w-0 space-y-4 md:space-y-5">
      {m.isPOS ? (
        <QuietPageHeader
          title={t("vouchers.stockTransfer")}
          subtitle={t("vouchers.transferStockBetweenLocations")}
          icon={<ArrowRightLeft className="h-5 w-5" aria-hidden="true" />}
        />
      ) : (
        // Shared voucher header; drafts are available in authorized ERP and Factory workflows.
        <VouchersHeader m={m} />
      )}

      {!m.isPOS && (
        <div className="hidden">
          <div ref={editor.output.printRef}>
            <PrintTemplate
              voucherType={m.activeTab === "payment" ? "Payment" : "Receipt"}
              paymentAccountName={editor.paymentAccount.name}
              date={editor.form.watch("voucherDate")}
              entries={editor.entries.filter((e) => e.accountId > 0 && e.amount)}
              notes={editor.form.watch("notes") || ""}
              total={editor.total}
              formatAmount={editor.output.formatAmount}
              companyName={m.selectedCompany?.name || ""}
            />
          </div>
        </div>
      )}

      {editor.accounts.loadFailed ? (
        <ErrorState
          title={t("vouchers.voucherAccountsUnavailable")}
          description={t("vouchers.someAccountChoicesCould")}
          actionLabel={t("vouchers.retryAccountData")}
          onAction={editor.accounts.retryLoad}
          className="border-destructive/30"
        />
      ) : null}

      {!m.isPOS && <VoucherTypeNav m={m} />}

      <VouchersWorkspace shell={m} editor={editor} posUser={posUser} />
      <CreateAccountModal
        open={editor.createAccount.isOpen}
        onClose={editor.createAccount.close}
        companyId={m.selectedCompany?.id || 0}
        onAccountCreated={editor.createAccount.onCreated}
        apiRequestFn={m.modeApiRequest}
      />
      <VoucherWhatsAppPromptDialog
        prompt={editor.whatsappPrompt.prompt}
        setPrompt={editor.whatsappPrompt.setPrompt}
        appMode={m.appMode}
      />
    </div>
  );
}

function VouchersHeader({ m }: { m: VoucherWorkspaceShell }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <QuietPageHeader title={t("vouchers.vouchers")} subtitle={t("vouchers.createAndManagePayment")}>
      {m.showOptionalDrafts && (
        <Link
          href={m.appMode === "factory" ? "/factory/optional-vouchers" : "/optional-vouchers"}
          className="inline-flex min-h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
          data-testid="link-vouchers-optional-drafts"
        >
          {t("vouchers.optionalVoucherDrafts")}
        </Link>
      )}
    </QuietPageHeader>
  );
}

/** The voucher types: one selector on phones, a row of tabs from tablets up. */
function VoucherTypeNav({ m }: { m: VoucherWorkspaceShell }) {
  const nav = {
    visibleSidebarGroups: m.visibleSidebarGroups,
    activeTab: m.activeTab,
    setActiveTab: (tab: string) => m.setActiveTab(tab as VoucherTab),
  };
  return (
    <>
      <VoucherMobileTabs {...nav} />
      <VoucherDesktopNav {...nav} />
    </>
  );
}
