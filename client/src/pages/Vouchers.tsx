import { Link } from "wouter";
import { CreateAccountModal } from "@/components/vouchers/CreateAccountModal";
import { PageHeader } from "@/components/PageHeader";
import { ArrowRightLeft } from "lucide-react";
import "@/pages/vouchers/pos-stock-transfer.css";
import "@/pages/vouchers/voucher-premium.css";
import type { VouchersProps, VoucherTab } from "./vouchersPageSupport";
import { walletMoney } from "@/pages/vouchers/voucherMoney";
import { PrintTemplate } from "@/components/vouchers/PrintTemplate";
import { VoucherMobileTabs } from "@/pages/vouchers/VoucherTabNav";

import { ErrorState } from "@/components/ui/page-state";
import { VouchersWorkspace } from "./VouchersWorkspace";
import { useVoucherWorkspaceShell } from "@/pages/vouchers/useVoucherWorkspaceShell";
import { usePaymentReceiptEditor } from "@/pages/vouchers/usePaymentReceiptEditor";
import { VoucherWhatsAppPromptDialog } from "@/pages/vouchers/VoucherWhatsAppPromptDialog";

export default function Vouchers({ posUser }: VouchersProps = {}) {
  const m = useVoucherWorkspaceShell(posUser);
  const editor = usePaymentReceiptEditor(m);
  const resolveClassName = () =>
    `space-y-4 md:space-y-5 ${m.isPOS ? "pos-stock-transfer-page" : ""} ${!m.isPOS && (m.activeTab === "payment" || m.activeTab === "receipt" || m.activeTab === "journal") ? `voucher-workspace voucher-workspace--${m.activeTab}` : ""}`;
  return (
    <div className={resolveClassName()}>
      {m.isPOS ? (
        <PageHeader
          title="Stock Transfer"
          subtitle="Transfer stock between locations"
          icon={<ArrowRightLeft className="h-6 w-6" aria-hidden="true" />}
        />
      ) : (
        // Shared voucher header; drafts are available in authorized ERP and Factory workflows.
        <PageHeader title="Vouchers" subtitle="Create and manage payment, receipt, and journal entries">
          {m.showOptionalDrafts && (
            <Link
              href={m.appMode === "factory" ? "/factory/optional-vouchers" : "/optional-vouchers"}
              className="inline-flex min-h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
              data-testid="link-vouchers-optional-drafts"
            >
              Optional voucher drafts
            </Link>
          )}
        </PageHeader>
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
              formatAmount={
                editor.fx.fxWallet ? walletMoney(editor.fx.fxPayoutCurrency ?? "USD").format : editor.money.format
              }
              companyName={m.selectedCompany?.name || ""}
            />
          </div>
        </div>
      )}

      {editor.accounts.loadFailed ? (
        <ErrorState
          title="Voucher accounts unavailable"
          description="Some account choices could not be loaded. Retry before entering a voucher."
          actionLabel="Retry account data"
          onAction={editor.accounts.retryLoad}
          className="border-destructive/30"
        />
      ) : null}

      {!m.isPOS && (
        <VoucherMobileTabs
          visibleSidebarGroups={m.visibleSidebarGroups}
          activeTab={m.activeTab}
          setActiveTab={(tab) => m.setActiveTab(tab as VoucherTab)}
        />
      )}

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
