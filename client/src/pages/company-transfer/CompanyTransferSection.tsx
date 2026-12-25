// Extracted from ./CompanyTransfer.tsx to keep that module under the source-size cap.
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Zap } from "lucide-react";
import { useCompanyTransferState } from "./useCompanyTransferState";
import { CompanyTransferHistoryCard } from "./CompanyTransferHistoryCard";
import { CompanyTransferSectionCardContent } from "./CompanyTransferSectionCardContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { companyTransferCatalog } from "@/i18n/catalog/company-transfer";

export function CompanyTransferSection({
  transfersError,
  refetchTransfers,
  accountOptions,
  addingModule,
  autoConfigQueries,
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
}: Pick<
  ReturnType<typeof useCompanyTransferState>,
  | "accountOptions"
  | "addingModule"
  | "autoConfigQueries"
  | "fromAccounts"
  | "handleSaveRule"
  | "isLoading"
  | "openAddRule"
  | "otherCompanies"
  | "ruleCashAccountIds"
  | "ruleDestAccountId"
  | "ruleDestAccounts"
  | "ruleDestCompanyId"
  | "ruleEnabled"
  | "saveRuleMutation"
  | "setAddingModule"
  | "setDeleteConfirmRuleId"
  | "setRuleDestAccountId"
  | "setRuleDestCompanyId"
  | "setRuleEnabled"
  | "setUndoTarget"
  | "toggleCashAccount"
  | "transfers"
  | "refetchTransfers"
  | "transfersError"
>) {
  const { t: mt } = useModuleTranslation(companyTransferCatalog);
  return (
    <div className="space-y-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Zap className="h-4 w-4 text-warning-soft-foreground" />
            {mt("company-transfer.automaticTransfer")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">{mt("company-transfer.whenRentalPayment")}</p>
        </CardHeader>
        <CompanyTransferSectionCardContent
          accountOptions={accountOptions}
          addingModule={addingModule}
          autoConfigQueries={autoConfigQueries}
          fromAccounts={fromAccounts}
          handleSaveRule={handleSaveRule}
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
          toggleCashAccount={toggleCashAccount}
        />
      </Card>

      <CompanyTransferHistoryCard
        isLoading={isLoading}
        refetchTransfers={refetchTransfers}
        setUndoTarget={setUndoTarget}
        transfers={transfers}
        transfersError={transfersError}
      />
    </div>
  );
}
