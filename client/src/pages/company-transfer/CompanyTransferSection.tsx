// Extracted from ./CompanyTransfer.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Undo2, Zap } from "lucide-react";
import { formatUsdBase, useCompanyTransferState } from "./useCompanyTransferState";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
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

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{mt("company-transfer.transferHistory")}</CardTitle>
          <RowsExportMenu
            title={mt("company-transfer.companyTransferHistory")}
            sheetName="Transfer History"
            rows={transfers}
            columns={[
              { header: "Date", value: (transfer) => transfer.transferDate },
              { header: "From", value: (transfer) => transfer.fromCompanyName },
              { header: "From Account", value: (transfer) => transfer.fromAccountName },
              { header: "To", value: (transfer) => transfer.toCompanyName },
              { header: "To Account", value: (transfer) => transfer.toAccountName },
              { header: "Amount (USD)", value: (transfer) => transfer.amount, type: "number" },
              { header: "Note", value: (transfer) => transfer.description ?? "—" },
            ]}
            resource="erp.accounts"
          />
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState className="m-4" />
          ) : transfersError && transfers.length === 0 ? (
            <ErrorState onAction={() => void refetchTransfers()} actionLabel="Try again" className="m-4" />
          ) : transfers.length === 0 ? (
            <EmptyState title={mt("company-transfer.noTransfersYet")} className="m-4" />
          ) : (
            <DataTable
              wrapperClassName="rounded-none border-0"
              rows={transfers}
              rowKey={(transfer) => transfer.id}
              rowProps={(transfer) => ({ "data-testid": `row-transfer-${transfer.id}` })}
              columns={[
                { id: "date", header: "Date", className: "text-sm", cell: (t) => t.transferDate },
                {
                  id: "from",
                  header: "From",
                  phone: "title",
                  className: "text-sm font-medium",
                  cell: (t) => t.fromCompanyName,
                },
                {
                  id: "fromAccount",
                  header: "From Account",
                  className: "text-sm text-muted-foreground",
                  cell: (t) => t.fromAccountName,
                },
                { id: "to", header: "To", className: "text-sm font-medium", cell: (t) => t.toCompanyName },
                {
                  id: "toAccount",
                  header: "To Account",
                  className: "text-sm text-muted-foreground",
                  cell: (t) => t.toAccountName,
                },
                {
                  id: "amount",
                  header: "Amount",
                  className: "font-mono text-sm font-semibold",
                  cell: (t) => formatUsdBase(t.amount),
                },
                { id: "note", header: "Note", className: "text-sm text-muted-foreground", value: (t) => t.description },
                {
                  id: "undo",
                  header: "Undo",
                  phone: "actions",
                  align: "end",
                  cell: (t) => (
                    <Button
                      aria-label={mt("company-transfer.undo")}
                      size="icon"
                      variant="ghost"
                      onClick={() => setUndoTarget(t)}
                      data-testid={`button-undo-${t.id}`}
                    >
                      <Undo2 className="h-4 w-4" />
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
