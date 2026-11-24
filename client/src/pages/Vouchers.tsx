import { Link } from "wouter";
import { CreateAccountModal } from "@/components/vouchers/CreateAccountModal";
import { PageHeader } from "@/components/PageHeader";
import { ArrowRightLeft } from "lucide-react";
import "@/pages/vouchers/pos-stock-transfer.css";
import "@/pages/vouchers/voucher-premium.css";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { VouchersProps } from "./vouchersPageSupport";
import { PrintTemplate } from "@/components/vouchers/PrintTemplate";
import { VoucherMobileTabs } from "@/pages/vouchers/VoucherTabNav";

import { ErrorState } from "@/components/ui/page-state";
import { useVouchersModel } from "./VouchersModel";
import { VouchersWorkspace } from "./VouchersWorkspace";

export default function Vouchers({ posUser }: VouchersProps = {}) {
  const m = useVouchersModel({ posUser });

  return (
    <div
      className={`space-y-4 md:space-y-5 ${m.isPOS ? "pos-stock-transfer-page" : ""} ${!m.isPOS && (m.activeTab === "payment" || m.activeTab === "receipt" || m.activeTab === "journal") ? `voucher-workspace voucher-workspace--${m.activeTab}` : ""}`}
    >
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
          <div ref={m.printRef}>
            <PrintTemplate
              voucherType={m.activeTab === "payment" ? "Payment" : "Receipt"}
              paymentAccountName={m.paymentAccountName}
              date={m.form.watch("voucherDate")}
              entries={m.entries.filter((e) => e.accountId > 0 && e.amount)}
              notes={m.form.watch("notes") || ""}
              total={m.total}
              formatAmount={m.formatAmount}
              companyName={m.selectedCompany?.name || ""}
            />
          </div>
        </div>
      )}

      {m.bankAccountsError || m.ledgerAccountsError || m.sidebarAccountsError ? (
        <ErrorState
          title="Voucher accounts unavailable"
          description="Some account choices could not be loaded. Retry before entering a voucher."
          actionLabel="Retry account data"
          onAction={() => {
            void m.refetchBankAccounts();
            void m.refetchLedgerAccounts();
            void m.refetchSidebarAccounts();
          }}
          className="border-destructive/30"
        />
      ) : null}

      {!m.isPOS && (
        <VoucherMobileTabs
          visibleSidebarGroups={m.visibleSidebarGroups}
          activeTab={m.activeTab}
          setActiveTab={(tab) => m.setActiveTab(tab as typeof m.activeTab)}
        />
      )}

      <VouchersWorkspace m={m} posUser={posUser} />
      <CreateAccountModal
        open={m.showCreateAccountModal}
        onClose={() => {
          m.setShowCreateAccountModal(false);
          m.setCreateAccountContext(null);
        }}
        companyId={m.selectedCompany?.id || 0}
        onAccountCreated={m.handleAccountCreated}
        apiRequestFn={m.modeApiRequest}
      />
      <AlertDialog
        open={!!m.waPendingPrompt}
        onOpenChange={(open) => {
          if (!open) m.setWaPendingPrompt(null);
        }}
      >
        <AlertDialogContent data-testid="dialog-whatsapp-prompt">
          <AlertDialogHeader>
            <AlertDialogTitle>Send Statement via WhatsApp?</AlertDialogTitle>
            <AlertDialogDescription>
              A WhatsApp statement is configured for this account. Would you like to send the{" "}
              <strong>{m.waPendingPrompt?.month}</strong> statement now, or skip and send it manually later?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-whatsapp-skip" onClick={() => m.setWaPendingPrompt(null)}>
              Skip for Now
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-whatsapp-send"
              disabled={m.sendWaStatementMutation.isPending}
              onClick={() => m.waPendingPrompt && m.sendWaStatementMutation.mutate(m.waPendingPrompt)}
            >
              {m.sendWaStatementMutation.isPending ? "Sending..." : "Send Now"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
