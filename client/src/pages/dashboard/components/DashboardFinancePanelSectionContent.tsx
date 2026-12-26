// Extracted from ./DashboardFinancePanelSection.tsx
import { MoveButtons } from "@/components/ui/move-buttons";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ArrowDownLeft, Check, ChevronsUpDown, GripVertical, Plus, X } from "lucide-react";
import { useDashboardFinancePanelState } from "./useDashboardFinancePanelState";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { type Account } from "@/pages/dashboard/types";
import { type Dispatch, type SetStateAction } from "react";

export function DashboardFinancePanelSectionContent({
  addAccountMutation,
  allAccounts,
  availableCashAccounts,
  cashAccountsError,
  cashComboboxOpen,
  displayedCashAccounts,
  dragCashRef,
  formatCashAmount,
  handleCashDrop,
  isAddDialogOpen,
  isViewer,
  removeAccountMutation,
  selectedAccountId,
  setCashComboboxOpen,
  setIsAddDialogOpen,
  setSelectedAccountId,
  totalAvailable,
}: Pick<
  Pick<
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
  >,
  | "addAccountMutation"
  | "allAccounts"
  | "availableCashAccounts"
  | "cashAccountsError"
  | "cashComboboxOpen"
  | "displayedCashAccounts"
  | "dragCashRef"
  | "formatCashAmount"
  | "handleCashDrop"
  | "isAddDialogOpen"
  | "isViewer"
  | "removeAccountMutation"
  | "selectedAccountId"
  | "setCashComboboxOpen"
  | "setIsAddDialogOpen"
  | "setSelectedAccountId"
  | "totalAvailable"
>) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <div className="p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <AvailableSection />
        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" disabled={isViewer} data-testid="button-add-cash-account">
              <Plus className="h-3.5 w-3.5 me-1" />
              {t("dashboard.add")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("dashboard.addAccountAvailable")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <label htmlFor="dashboard-cash-account" className="text-sm font-medium mb-2 block">
                  {t("dashboard.account")}
                </label>
                <Popover open={cashComboboxOpen} onOpenChange={setCashComboboxOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={cashComboboxOpen}
                      className="w-full justify-between"
                      id="dashboard-cash-account"
                      data-testid="select-account"
                    >
                      {selectedAccountId
                        ? availableCashAccounts.find((acc) => acc.id === selectedAccountId)?.name ||
                          t("dashboard.selectAccount")
                        : t("dashboard.searchAccounts")}
                      <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-full p-0" align="start">
                    <Command>
                      <CommandInput placeholder={t("dashboard.searchAccounts")} />
                      <CommandList>
                        <CommandEmpty>{t("dashboard.noAccountFound")}</CommandEmpty>
                        <CommandGroup>
                          {availableCashAccounts.map((account) => (
                            <CashAccountOption
                              key={account.id}
                              account={account}
                              setSelectedAccountId={setSelectedAccountId}
                              setCashComboboxOpen={setCashComboboxOpen}
                              selectedAccountId={selectedAccountId}
                            />
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
              <Button
                onClick={() => {
                  const account = allAccounts.find((a) => a.id === selectedAccountId);
                  if (account) {
                    addAccountMutation.mutate({ accountType: account.type, accountId: account.accountId });
                  }
                }}
                disabled={!selectedAccountId || addAccountMutation.isPending}
                className="w-full"
                data-testid="button-save-cash-account"
              >
                {addAccountMutation.isPending ? t("dashboard.adding") : t("dashboard.addAccount")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {cashAccountsError ? (
        <p className="text-sm text-destructive text-center py-4">{t("dashboard.errorLoadingAccounts")}</p>
      ) : displayedCashAccounts.length === 0 ? (
        <EmptyState title={t("dashboard.noAccountsAddedYet")} className="min-h-0 py-6" />
      ) : (
        <div className="space-y-1">
          {displayedCashAccounts.map((dca, index, list) => {
            const balance = parseFloat(String(dca.account.balance || dca.account.currentBalance || 0));
            return (
              <div
                key={dca.id}
                draggable={!isViewer}
                onDragStart={() => {
                  if (isViewer) return;
                  dragCashRef.current = dca.id;
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => !isViewer && handleCashDrop(dca.id)}
                className="flex items-center gap-2 py-2 px-2 rounded-sm hover-elevate group cursor-grab active:cursor-grabbing"
                data-testid={`cash-account-row-${dca.id}`}
              >
                <GripVertical className="h-4 w-4 text-muted-foreground/60 shrink-0 max-sm:hidden pointer-coarse:hidden" />
                <span className="flex-1 text-sm font-medium truncate">{dca.account.name}</span>
                {!isViewer && (
                  <MoveButtons
                    label={dca.account.name}
                    onMoveUp={
                      index > 0
                        ? () => {
                            dragCashRef.current = dca.id;
                            handleCashDrop(list[index - 1].id);
                          }
                        : undefined
                    }
                    onMoveDown={
                      index < list.length - 1
                        ? () => {
                            dragCashRef.current = dca.id;
                            handleCashDrop(list[index + 1].id);
                          }
                        : undefined
                    }
                  />
                )}
                <span
                  className="text-sm font-bold font-mono text-chart-2 shrink-0"
                  data-testid={`text-balance-${dca.id}`}
                >
                  {formatCashAmount(balance)}
                </span>
                <Button
                  aria-label={t("dashboard.remove")}
                  size="icon"
                  variant="ghost"
                  className="ms-1 opacity-100 md:opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0"
                  onClick={() => !isViewer && removeAccountMutation.mutate(dca.id)}
                  disabled={isViewer}
                  data-testid={`button-remove-cash-account-${dca.id}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
          <div className="flex items-center justify-between py-2 px-2 bg-chart-2/10 rounded-sm font-semibold mt-1">
            <span className="text-sm">{t("dashboard.totalAvailable")}</span>
            <span className="text-sm font-mono text-chart-2">{formatCashAmount(totalAvailable)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function CashAccountOption({
  account,
  setSelectedAccountId,
  setCashComboboxOpen,
  selectedAccountId,
}: {
  account: Account;
  setSelectedAccountId: Dispatch<SetStateAction<string>>;
  setCashComboboxOpen: Dispatch<SetStateAction<boolean>>;
  selectedAccountId: string;
}) {
  return (
    <CommandItem
      value={account.name}
      onSelect={() => {
        setSelectedAccountId(account.id);
        setCashComboboxOpen(false);
      }}
    >
      <Check className={cn("me-2 h-4 w-4", selectedAccountId === account.id ? "opacity-100" : "opacity-0")} />
      {account.name}
    </CommandItem>
  );
}

function AvailableSection() {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <h3 className="text-sm font-semibold text-chart-2 flex items-center gap-1.5">
      <ArrowDownLeft className="h-4 w-4" />
      {t("dashboard.available")}
    </h3>
  );
}
