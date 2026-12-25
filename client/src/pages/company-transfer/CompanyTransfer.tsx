import { PageHeader } from "@/components/PageHeader";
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
import { formatUsdBase, useCompanyTransferState } from "./useCompanyTransferState";
import { CompanyTransferSection } from "./CompanyTransferSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { companyTransferCatalog } from "@/i18n/catalog/company-transfer";

export default function CompanyTransfer() {
  const { t, tNode } = useModuleTranslation(companyTransferCatalog);
  const {
    transfersError,
    refetchTransfers,
    accountOptions,
    addingModule,
    autoConfigQueries,
    deleteConfirmRuleId,
    deleteRuleMutation,
    fromAccounts,
    handleSaveRule,
    isLoading,
    openAddRule,
    otherCompanies,
    ruleCashAccountIds,
    ruleDestAccountId,
    ruleDestAccounts,
    ruleDestCompanyId,
    ruleEnabled,
    saveRuleMutation,
    setAddingModule,
    setDeleteConfirmRuleId,
    setRuleDestAccountId,
    setRuleDestCompanyId,
    setRuleEnabled,
    setUndoTarget,
    toggleCashAccount,
    transfers,
    undoMutation,
    undoTarget,
  } = useCompanyTransferState();

  return (
    <div className="flex h-full flex-col overflow-auto">
      <CompanyTransferCompanyTransferSection />

      <CompanyTransferSection
        transfersError={transfersError}
        refetchTransfers={refetchTransfers}
        accountOptions={accountOptions}
        addingModule={addingModule}
        autoConfigQueries={autoConfigQueries}
        fromAccounts={fromAccounts}
        handleSaveRule={handleSaveRule}
        isLoading={isLoading}
        openAddRule={openAddRule}
        otherCompanies={otherCompanies}
        ruleCashAccountIds={ruleCashAccountIds}
        ruleDestAccountId={ruleDestAccountId}
        ruleDestAccounts={ruleDestAccounts}
        ruleDestCompanyId={ruleDestCompanyId}
        ruleEnabled={ruleEnabled}
        saveRuleMutation={saveRuleMutation}
        setAddingModule={setAddingModule}
        setDeleteConfirmRuleId={setDeleteConfirmRuleId}
        setRuleDestAccountId={setRuleDestAccountId}
        setRuleDestCompanyId={setRuleDestCompanyId}
        setRuleEnabled={setRuleEnabled}
        setUndoTarget={setUndoTarget}
        toggleCashAccount={toggleCashAccount}
        transfers={transfers}
      />

      <AlertDialog open={!!undoTarget} onOpenChange={(open) => !open && setUndoTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("company-transfer.reverseTransfer")}</AlertDialogTitle>
            <AlertDialogDescription>
              {undoTarget && (
                <>
                  {tNode("company-transfer.thisWillReverseThe", {
                    amount: <strong>{formatUsdBase(undoTarget.amount)}</strong>,
                    fromCompanyName: <strong>{undoTarget.fromCompanyName}</strong>,
                    toCompanyName: <strong>{undoTarget.toCompanyName}</strong>,
                    transferDate: <strong>{undoTarget.transferDate}</strong>,
                  })}
                  <br />
                  <br />
                  {t("company-transfer.bothCompanyBalances")}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("company-transfer.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => undoTarget && undoMutation.mutate(undoTarget.id)}
              data-testid="button-confirm-undo"
            >
              {undoMutation.isPending ? t("company-transfer.reversing") : t("company-transfer.yesReverse")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteConfirmRuleId} onOpenChange={(open) => !open && setDeleteConfirmRuleId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("company-transfer.removeAutoTransfer")}</AlertDialogTitle>
            <AlertDialogDescription>{t("company-transfer.ruleDeletedPayments")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("company-transfer.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => deleteConfirmRuleId && deleteRuleMutation.mutate(deleteConfirmRuleId)}
              data-testid="button-confirm-delete-rule"
            >
              {deleteRuleMutation.isPending ? t("company-transfer.removing") : t("company-transfer.removeRule")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CompanyTransferCompanyTransferSection() {
  const { t } = useModuleTranslation(companyTransferCatalog);
  return (
    <div className="shrink-0 border-b px-6 py-4">
      <PageHeader
        title={t("company-transfer.companyTransfer")}
        subtitle="Move a balance from one company to another. The amount is removed from the source and added to the destination."
      />
    </div>
  );
}
