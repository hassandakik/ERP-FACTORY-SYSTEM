// Extracted from ./Vouchers.tsx
import { CreditNoteTab } from "@/components/vouchers/CreditNoteTab";
import StockTransferOrder from "@/pages/stock-transfer-order/StockTransferOrder.tsx";
import { StockTransferForm } from "@/pages/vouchers/StockTransferForm";
import { StockAdjustmentForm } from "@/pages/vouchers/StockAdjustmentForm";
import { SplitVoucherButton } from "@/pages/vouchers/SplitVoucherDialog";
import { JournalForm } from "@/pages/vouchers/JournalForm";
import { VoucherDesktopNav } from "@/pages/vouchers/VoucherTabNav";
import { PaymentReceiptVoucherPanel } from "@/pages/vouchers/PaymentReceiptVoucherPanel";
import type { VoucherWorkspaceShell } from "@/pages/vouchers/useVoucherWorkspaceShell";
import type { PaymentReceiptEditor } from "@/pages/vouchers/usePaymentReceiptEditor";
import type { AuthMe } from "@shared/apiTypes";
import type { VoucherTab } from "./vouchersPageSupport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function VouchersWorkspace({
  shell,
  editor,
  posUser,
}: {
  shell: VoucherWorkspaceShell;
  editor: PaymentReceiptEditor;
  posUser: Pick<AuthMe, "assignedLocationId"> | null | undefined;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="flex gap-5">
      {!shell.isPOS && (
        <VoucherDesktopNav
          visibleSidebarGroups={shell.visibleSidebarGroups}
          activeTab={shell.activeTab}
          setActiveTab={(tab) => shell.setActiveTab(tab as VoucherTab)}
        />
      )}

      <div className="flex-1 min-w-0">
        {!shell.isPOS && shell.isFactoryMode && shell.visibleVoucherTabs.length === 0 && (
          <div className="rounded-md border p-6 text-sm text-muted-foreground">{t("vouchers.noVoucherTabsAre")}</div>
        )}
        {renderSplitVoucher(shell)}
        {renderVoucherShell(shell, editor)}

        {!shell.isPOS && shell.canShowVoucherTab("journal") && shell.activeTab === "journal" && (
          <JournalForm voucherIdToEdit={shell.voucherIdToEdit} isPOS={shell.isPOS} />
        )}

        {(shell.isPOS || (shell.canShowVoucherTab("transfer") && shell.activeTab === "transfer")) && (
          <StockTransferForm
            voucherIdToEdit={shell.voucherIdToEdit}
            isPOS={shell.isPOS}
            posUser={posUser ?? undefined}
          />
        )}

        {!shell.isPOS && shell.canShowVoucherTab("adjustment") && shell.activeTab === "adjustment" && (
          <StockAdjustmentForm voucherIdToEdit={shell.voucherIdToEdit} isPOS={shell.isPOS} />
        )}

        {renderVoucherTab(shell, editor)}

        {!shell.isPOS && shell.canShowVoucherTab("transferorder") && shell.activeTab === "transferorder" && (
          <StockTransferOrder
            onSwitchToNormalView={() => {
              shell.setActiveTab("transfer");
              if (shell.voucherIdToEdit) {
                shell.setLocation(`/vouchers?edit=${shell.voucherIdToEdit}&tab=transfer`);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

function renderVoucherShell(shell: VoucherWorkspaceShell, editor: PaymentReceiptEditor) {
  return (
    !shell.isPOS &&
    (shell.activeTab === "payment" || shell.activeTab === "receipt") &&
    shell.canShowVoucherTab(shell.activeTab) && (
      <PaymentReceiptVoucherPanel
        key={shell.activeTab}
        kind={shell.activeTab}
        editor={editor}
        isEditMode={!!shell.voucherIdToEdit}
        isFactoryCompany={shell.isFactoryCompany}
      />
    )
  );
}

function renderVoucherTab(shell: VoucherWorkspaceShell, editor: PaymentReceiptEditor) {
  return (
    !shell.isPOS &&
    shell.canShowVoucherTab("creditnote") &&
    shell.activeTab === "creditnote" && (
      <div className="space-y-4">
        <CreditNoteTab
          allAccounts={editor.accounts.all}
          editVoucherId={shell.activeTab === "creditnote" ? editor.editVoucherId : null}
        />
      </div>
    )
  );
}

function renderSplitVoucher(shell: VoucherWorkspaceShell) {
  if (shell.isPOS || shell.isRetailCompany || shell.voucherIdToEdit || !shell.selectedCompany) return null;
  const tab = shell.activeTab;
  if ((tab !== "payment" && tab !== "journal") || !shell.canShowVoucherTab(tab)) return null;
  return (
    <SplitVoucherButton
      key={shell.selectedCompany.id + ":" + tab}
      companyId={shell.selectedCompany.id}
      voucherType={tab === "payment" ? "Payment" : "Journal"}
    />
  );
}
