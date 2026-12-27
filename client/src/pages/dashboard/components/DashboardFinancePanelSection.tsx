// Extracted from ./DashboardFinancePanel.tsx to keep that module under the source-size cap.
import { MoveButtons } from "@/components/ui/move-buttons";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ArrowUpRight, Check, ChevronsUpDown, GripVertical, Plus, X } from "lucide-react";
import { useDashboardFinancePanelState } from "./useDashboardFinancePanelState";
import { EmptyState } from "@/components/ui/page-state";
import { DashboardFinancePanelSectionContent } from "./DashboardFinancePanelSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

export function DashboardFinancePanelSection({
  addAccountMutation,
  addPayableAccountMutation,
  allAccounts,
  availableCashAccounts,
  availablePayableAccounts,
  cashAccountsError,
  cashComboboxOpen,
  dashboardPayableAccounts,
  displayedCashAccounts,
  dragCashRef,
  dragPayableRef,
  formatCashAmount,
  handleCashDrop,
  handlePayableDrop,
  isAddDialogOpen,
  isAddPayableDialogOpen,
  isViewer,
  payableAccountsError,
  payableComboboxOpen,
  removeAccountMutation,
  removePayableAccountMutation,
  selectedAccountId,
  selectedPayableAccountId,
  setCashComboboxOpen,
  setIsAddDialogOpen,
  setIsAddPayableDialogOpen,
  setPayableComboboxOpen,
  setSelectedAccountId,
  setSelectedPayableAccountId,
  totalAvailable,
  totalPayable,
}: Pick<
  ReturnType<typeof useDashboardFinancePanelState>,
  | "addAccountMutation"
  | "addPayableAccountMutation"
  | "allAccounts"
  | "availableCashAccounts"
  | "availablePayableAccounts"
  | "cashAccountsError"
  | "cashComboboxOpen"
  | "dashboardPayableAccounts"
  | "displayedCashAccounts"
  | "dragCashRef"
  | "dragPayableRef"
  | "formatCashAmount"
  | "handleCashDrop"
  | "handlePayableDrop"
  | "isAddDialogOpen"
  | "isAddPayableDialogOpen"
  | "isViewer"
  | "payableAccountsError"
  | "payableComboboxOpen"
  | "removeAccountMutation"
  | "removePayableAccountMutation"
  | "selectedAccountId"
  | "selectedPayableAccountId"
  | "setCashComboboxOpen"
  | "setIsAddDialogOpen"
  | "setIsAddPayableDialogOpen"
  | "setPayableComboboxOpen"
  | "setSelectedAccountId"
  | "setSelectedPayableAccountId"
  | "totalAvailable"
  | "totalPayable"
>) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const selectedPayable = availablePayableAccounts.find((acc) => acc.accountId === selectedPayableAccountId);
  const payableAccountName =
    selectedPayable?.name || t(selectedPayableAccountId > 0 ? "dashboard.selectAccount" : "dashboard.searchAccounts");
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x">
      {/* ─── Available ─── */}
      <DashboardFinancePanelSectionContent
        addAccountMutation={addAccountMutation}
        allAccounts={allAccounts}
        availableCashAccounts={availableCashAccounts}
        cashAccountsError={cashAccountsError}
        cashComboboxOpen={cashComboboxOpen}
        displayedCashAccounts={displayedCashAccounts}
        dragCashRef={dragCashRef}
        formatCashAmount={formatCashAmount}
        handleCashDrop={handleCashDrop}
        isAddDialogOpen={isAddDialogOpen}
        isViewer={isViewer}
        removeAccountMutation={removeAccountMutation}
        selectedAccountId={selectedAccountId}
        setCashComboboxOpen={setCashComboboxOpen}
        setIsAddDialogOpen={setIsAddDialogOpen}
        setSelectedAccountId={setSelectedAccountId}
        totalAvailable={totalAvailable}
      />

      {/* ─── To Pay ─── */}
      <div className="p-4 sm:p-5 border-t lg:border-t-0">
        <div className="flex items-center justify-between mb-3">
          <PaySection />
          <Dialog open={isAddPayableDialogOpen} onOpenChange={setIsAddPayableDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline" disabled={isViewer} data-testid="button-add-payable-account">
                <Plus className="h-3.5 w-3.5 me-1" />
                {t("dashboard.add")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("dashboard.addAccountPay")}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <label htmlFor="dashboard-payable-account" className="text-sm font-medium mb-2 block">
                    {t("dashboard.account")}
                  </label>
                  <Popover open={payableComboboxOpen} onOpenChange={setPayableComboboxOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={payableComboboxOpen}
                        className="w-full justify-between"
                        id="dashboard-payable-account"
                        data-testid="select-payable-account"
                      >
                        {payableAccountName}
                        <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-full p-0" align="start">
                      <Command>
                        <CommandInput placeholder={t("dashboard.searchAccounts")} />
                        <CommandList>
                          <CommandEmpty>{t("dashboard.noAccountFound")}</CommandEmpty>
                          <CommandGroup>
                            {availablePayableAccounts.map((account) => (
                              <CommandItem
                                key={account.accountId}
                                value={account.name}
                                onSelect={() => {
                                  setSelectedPayableAccountId(account.accountId);
                                  setPayableComboboxOpen(false);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "me-2 h-4 w-4",
                                    selectedPayableAccountId === account.accountId ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                {account.name}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                <Button
                  onClick={() => addPayableAccountMutation.mutate({ accountId: selectedPayableAccountId })}
                  disabled={selectedPayableAccountId === 0 || addPayableAccountMutation.isPending}
                  className="w-full"
                  data-testid="button-save-payable-account"
                >
                  {addPayableAccountMutation.isPending ? t("dashboard.adding") : t("dashboard.addAccount")}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {payableAccountsError ? (
          <p className="text-sm text-destructive text-center py-4">{t("dashboard.errorLoadingAccounts")}</p>
        ) : dashboardPayableAccounts.length === 0 ? (
          <EmptyState title={t("dashboard.noAccountsAddedYet")} className="min-h-0 py-6" />
        ) : (
          <div className="space-y-1">
            {dashboardPayableAccounts.map((account, index, list) => (
              <div
                key={account.id}
                draggable={!isViewer}
                onDragStart={() => {
                  if (isViewer) return;
                  dragPayableRef.current = account.id;
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => !isViewer && handlePayableDrop(account.id)}
                className="flex items-center gap-2 py-2 px-2 rounded-sm hover-elevate group cursor-grab active:cursor-grabbing"
                data-testid={`payable-account-row-${account.id}`}
              >
                <GripVertical className="h-4 w-4 text-muted-foreground/60 shrink-0 max-sm:hidden pointer-coarse:hidden" />
                <span className="flex-1 text-sm font-medium truncate">{account.name}</span>
                {!isViewer && (
                  <MoveButtons
                    label={account.name}
                    onMoveUp={
                      index > 0
                        ? () => {
                            dragPayableRef.current = account.id;
                            handlePayableDrop(list[index - 1].id);
                          }
                        : undefined
                    }
                    onMoveDown={
                      index < list.length - 1
                        ? () => {
                            dragPayableRef.current = account.id;
                            handlePayableDrop(list[index + 1].id);
                          }
                        : undefined
                    }
                  />
                )}
                <span
                  className="text-sm font-bold font-mono text-destructive shrink-0"
                  data-testid={`text-payable-${account.id}`}
                >
                  {formatCashAmount(account.balance === 0 ? 0 : -account.balance)}
                </span>
                <Button
                  aria-label={t("dashboard.remove")}
                  size="icon"
                  variant="ghost"
                  className="ms-1 opacity-100 md:opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0"
                  onClick={() => !isViewer && removePayableAccountMutation.mutate(account.id)}
                  disabled={isViewer}
                  data-testid={`button-remove-payable-account-${account.id}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between py-2 px-2 bg-destructive/10 rounded-sm font-semibold mt-1">
              <span className="text-sm">{t("dashboard.totalPay")}</span>
              <span className="text-sm font-mono text-destructive">{formatCashAmount(totalPayable)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PaySection() {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <h3 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
      <ArrowUpRight className="h-4 w-4" />
      {t("dashboard.pay")}
    </h3>
  );
}
