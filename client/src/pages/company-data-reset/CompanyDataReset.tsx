import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Trash2, Shield, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useCompanyDataResetState } from "./useCompanyDataResetState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { companyDataResetCatalog } from "@/i18n/catalog/company-data-reset";

export default function CompanyDataReset() {
  const { t, tNode } = useModuleTranslation(companyDataResetCatalog);
  const {
    selectedCompanyId,
    setSelectedCompanyId,
    selectedAccountIds,
    clearStockOpeningBalances,
    setClearStockOpeningBalances,
    confirmDialogOpen,
    setConfirmDialogOpen,
    undoDialogOpen,
    setUndoDialogOpen,
    loadingCompanies,
    companies,
    loadingAccounts,
    allLedgerAccounts,
    resetMutation,
    undoMutation,
    handleUndo,
    confirmUndo,
    toggleAccount,
    selectAll,
    clearSelection,
    handleReset,
    confirmReset,
  } = useCompanyDataResetState();

  if (loadingCompanies) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title={t("company-data-reset.companyDataReset")}
        subtitle="Clear vouchers and opening balances for selected accounts. Supplier balances are preserved."
      />

      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            {t("company-data-reset.warningDestructive")}
          </CardTitle>
          <CardDescription>
            {tNode("company-data-reset.deleteAllVouchersIncluding", {
              value: <strong className="text-foreground"> {t("company-data-reset.onlyOtwWayContainer")}</strong>,
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-medium">{t("company-data-reset.selectCompany")}</label>
            <Select value={selectedCompanyId} onValueChange={setSelectedCompanyId}>
              <SelectTrigger data-testid="select-company">
                <SelectValue placeholder={t("company-data-reset.chooseCompany")} />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id.toString()}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedCompanyId && (
            <>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">{t("company-data-reset.selectAccountsClear")}</label>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={selectAll}>
                      {t("company-data-reset.selectAll")}
                    </Button>
                    <Button variant="outline" size="sm" onClick={clearSelection}>
                      {t("company-data-reset.clear")}
                    </Button>
                  </div>
                </div>

                {loadingAccounts ? (
                  <Skeleton className="h-40 w-full" />
                ) : (
                  <div className="space-y-4">
                    <div className="bg-success-soft p-3 rounded-md border border-success-soft-border">
                      <div className="flex items-center gap-2 mb-2">
                        <Shield className="h-4 w-4 text-success-soft-foreground" />
                        <span className="text-sm font-medium text-success-soft-foreground">
                          {t("company-data-reset.protectedSupplier")}
                        </span>
                      </div>
                      <p className="text-xs text-success-soft-foreground">{t("company-data-reset.supplierBalances")}</p>
                    </div>

                    <div className="border rounded-md max-h-96 overflow-y-auto">
                      {allLedgerAccounts.length === 0 ? (
                        <p className="p-4 text-sm text-muted-foreground">{t("company-data-reset.noAccountsFound")}</p>
                      ) : (
                        <div className="divide-y">
                          {allLedgerAccounts.map((account) => (
                            <div key={account.id} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                              <Checkbox
                                checked={selectedAccountIds.includes(account.id)}
                                onCheckedChange={() => toggleAccount(account.id)}
                                data-testid={`checkbox-account-${account.id}`}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs text-muted-foreground">{account.code}</span>
                                  <span className="text-sm truncate">{account.name}</span>
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  <Badge variant="outline" className="text-xs">
                                    {account.accountType}
                                  </Badge>
                                  {account.openingBalance && parseFloat(account.openingBalance) !== 0 && (
                                    <Badge variant="secondary" className="text-xs">
                                      {tNode("company-data-reset.opening", {
                                        openingBalanceSide: account.openingBalanceSide,
                                        openingBalance: account.openingBalance,
                                      })}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 p-3 border rounded-md">
                <Checkbox
                  checked={clearStockOpeningBalances}
                  onCheckedChange={(checked) => setClearStockOpeningBalances(!!checked)}
                  data-testid="checkbox-stock-opening"
                />
                <div>
                  <label className="text-sm font-medium">{t("company-data-reset.clearStockItem")}</label>
                  <p className="text-xs text-muted-foreground">{t("company-data-reset.resetOpeningqty")}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t">
                <div className="text-sm text-muted-foreground">
                  {tNode("company-data-reset.accountSSelected", { count: selectedAccountIds.length })}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={handleUndo}
                    disabled={undoMutation.isPending}
                    data-testid="button-undo"
                  >
                    <Undo2 className="h-4 w-4 me-2" />
                    {undoMutation.isPending ? t("company-data-reset.restoring") : t("company-data-reset.undoLastReset")}
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={handleReset}
                    disabled={
                      (selectedAccountIds.length === 0 && !clearStockOpeningBalances) || resetMutation.isPending
                    }
                    data-testid="button-reset"
                  >
                    <Trash2 className="h-4 w-4 me-2" />
                    {resetMutation.isPending
                      ? t("company-data-reset.resetting")
                      : t("company-data-reset.resetSelectedData")}
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        title={t("company-data-reset.absolutelySure")}
        tone="destructive"
        confirmText="Yes, Reset Data"
        onConfirm={confirmReset}
        description={
          <div className="space-y-2">
            <p>{t("company-data-reset.thisWill")}</p>
            <ul className="list-disc ps-5 space-y-1">
              <li>{t("company-data-reset.deleteAllVouchers")}</li>
              <li>{tNode("company-data-reset.clearOpeningBalances", { count: selectedAccountIds.length })}</li>
              {clearStockOpeningBalances && <li>{t("company-data-reset.resetStockItem")}</li>}
            </ul>
            <p className="font-medium mt-2 text-success">{t("company-data-reset.onlyOtwWayContainerPurchase")}</p>
            <p className="text-sm">{t("company-data-reset.useUndoLastReset")}</p>
          </div>
        }
      />

      <ConfirmDialog
        open={undoDialogOpen}
        onOpenChange={setUndoDialogOpen}
        title={t("company-data-reset.restoreDeleted")}
        confirmText="Yes, Restore Vouchers"
        onConfirm={confirmUndo}
        description={t("company-data-reset.restoreAllPreviously")}
      />
    </div>
  );
}
