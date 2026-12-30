import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { SURFACE_CLASS } from "@/components/pageLook";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";
import type { useDashboard } from "../useDashboard";
import { DashboardAccountList } from "./DashboardAccountList";
import { DashboardAccountPicker } from "./DashboardAccountPicker";

type DashboardProps = { dashboard: ReturnType<typeof useDashboard> };

/** Money available against what has to be paid, and what is left. */
export function DashboardCash({ dashboard }: DashboardProps) {
  const { netCashPosition, formatCashAmount } = dashboard;
  return (
    <section className={SURFACE_CLASS}>
      <div className="grid divide-border/60 max-lg:divide-y lg:grid-cols-2 lg:divide-x">
        <AvailableList dashboard={dashboard} />
        <PayableList dashboard={dashboard} />
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-border/60 bg-muted/30 px-5 py-4 sm:px-7">
        <span className="text-sm text-muted-foreground">{uiLabel("net")}</span>
        <span
          className={cn(
            "text-xl font-semibold tracking-tight tabular-nums",
            netCashPosition < 0 && "text-destructive-soft-foreground"
          )}
          data-testid="text-net-position"
        >
          {formatCashAmount(netCashPosition)}
        </span>
      </div>
    </section>
  );
}

function AvailableList({ dashboard }: DashboardProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { addAccountMutation, formatCashAmount, isViewer, selectedAccountId } = dashboard;
  const save = () => {
    const account = dashboard.allAccounts.find((candidate) => candidate.id === selectedAccountId);
    if (account) addAccountMutation.mutate({ accountType: account.type, accountId: account.accountId });
  };
  return (
    <DashboardAccountList
      kind="cash"
      title={t("dashboard.available")}
      dot="bg-success"
      total={formatCashAmount(dashboard.totalAvailable)}
      totalTestId="text-total-available"
      failed={!!dashboard.cashAccountsError}
      rows={dashboard.displayedCashAccounts.map(({ id, account }) => ({
        id,
        name: account.name,
        amount: formatCashAmount(parseFloat(String(account.balance || account.currentBalance || 0))),
      }))}
      amountTestId="text-balance"
      dragRef={dashboard.dragCashRef}
      onDrop={dashboard.handleCashDrop}
      onRemove={(id) => dashboard.removeAccountMutation.mutate(id)}
      isViewer={isViewer}
      picker={
        <DashboardAccountPicker
          title={t("dashboard.addAccountAvailable")}
          options={dashboard.availableCashAccounts.map((account) => ({ key: account.id, name: account.name }))}
          selected={selectedAccountId}
          onSelect={dashboard.setSelectedAccountId}
          onSave={save}
          saving={addAccountMutation.isPending}
          disabled={isViewer}
          open={dashboard.isAddDialogOpen}
          onOpenChange={dashboard.setIsAddDialogOpen}
          listOpen={dashboard.cashComboboxOpen}
          onListOpenChange={dashboard.setCashComboboxOpen}
          testIds={{ add: "button-add-cash-account", select: "select-account", save: "button-save-cash-account" }}
        />
      }
    />
  );
}

function PayableList({ dashboard }: DashboardProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { addPayableAccountMutation, formatCashAmount, isViewer, selectedPayableAccountId } = dashboard;
  return (
    <DashboardAccountList
      kind="payable"
      title={t("dashboard.pay")}
      dot="bg-destructive/70 dark:bg-destructive-soft-foreground/70"
      total={formatCashAmount(dashboard.totalPayable)}
      totalTestId="text-total-payable"
      failed={!!dashboard.payableAccountsError}
      rows={dashboard.dashboardPayableAccounts.map(({ id, name, balance }) => ({
        id,
        name,
        amount: formatCashAmount(balance === 0 ? 0 : -balance),
      }))}
      amountTestId="text-payable"
      dragRef={dashboard.dragPayableRef}
      onDrop={dashboard.handlePayableDrop}
      onRemove={(id) => dashboard.removePayableAccountMutation.mutate(id)}
      isViewer={isViewer}
      picker={
        <DashboardAccountPicker
          title={t("dashboard.addAccountPay")}
          options={dashboard.availablePayableAccounts.map(({ accountId, name }) => ({ key: accountId, name }))}
          selected={selectedPayableAccountId}
          onSelect={dashboard.setSelectedPayableAccountId}
          onSave={() => addPayableAccountMutation.mutate({ accountId: selectedPayableAccountId })}
          saving={addPayableAccountMutation.isPending}
          disabled={isViewer}
          open={dashboard.isAddPayableDialogOpen}
          onOpenChange={dashboard.setIsAddPayableDialogOpen}
          listOpen={dashboard.payableComboboxOpen}
          onListOpenChange={dashboard.setPayableComboboxOpen}
          testIds={{
            add: "button-add-payable-account",
            select: "select-payable-account",
            save: "button-save-payable-account",
          }}
        />
      }
    />
  );
}
