import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Plus, Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useFactoryEmployeeAdvancesTabState } from "./useFactoryEmployeeAdvancesTabState";
import { FactoryEmployeeAdvancesTabSection } from "./FactoryEmployeeAdvancesTabSection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { FactoryEmployeeRepaymentDialog } from "./FactoryEmployeeRepaymentDialog";
import { FactoryEmployeeAdvancesTabDialog } from "./FactoryEmployeeAdvancesTabDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export default function FactoryEmployeeAdvancesTab() {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmtUsd = useDisplayUsdFormatter();
  const fmt = fmtUsd;
  const {
    refetch,
    isError,
    advancesData,
    addForm,
    addMutation,
    addOpen,
    advances,
    cashAccounts,
    deleteConfirm,
    deleteMutation,
    empFilter,
    employees,
    isLoading,
    recordChanges,
    repayForm,
    repayMutation,
    repayOpen,
    setAddOpen,
    setDeleteConfirm,
    setEmpFilter,
    setRepayForm,
    setRepayOpen,
    setStatusFilter,
    statusFilter,
    totalOutstanding,
  } = useFactoryEmployeeAdvancesTabState();

  return (
    <div className="space-y-5">
      {/* Filter + actions row */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={empFilter} onValueChange={setEmpFilter}>
          <SelectTrigger className="w-44" aria-label={t("factory-payroll.employee")} data-testid="select-emp-filter">
            <SelectValue placeholder={t("factory-payroll.allEmployees")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-payroll.allEmployees2")}</SelectItem>
            {employees.map((e) => (
              <SelectItem key={e.id} value={String(e.id)}>
                {e.firstName} {e.lastName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as React.SetStateAction<"open" | "all" | "paid">)}
        >
          <SelectTrigger className="w-36" aria-label={t("factory-payroll.status")} data-testid="select-status-filter">
            <SelectValue />
          </SelectTrigger>
          <AdvanceStatusOptions />
        </Select>
        {!isLoading && advances.some((a) => !a.fullyPaid) && (
          <div className="flex items-center gap-2 rounded-lg border bg-warning-soft border-warning-soft-border px-3 py-1.5 text-sm">
            <Banknote className="h-4 w-4 text-warning-soft-foreground shrink-0" />
            <span className="text-muted-foreground">{t("factory-payroll.outstanding")}</span>
            <span className="font-semibold font-mono text-warning-soft-foreground">{fmtUsd(totalOutstanding)}</span>
          </div>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <EmployeeAdvancesSection advances={advances} />
          {recordChanges.canCreate("POST", "/api/factory/employee-advances") && (
            <Button onClick={() => setAddOpen(true)} data-testid="button-add-advance">
              <Plus className="h-4 w-4 me-2" /> {t("factory-payroll.addAdvance")}
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      <FactoryEmployeeAdvancesTabSection
        refetch={refetch}
        isError={isError}
        advancesData={advancesData}
        advances={advances}
        empFilter={empFilter}
        isLoading={isLoading}
        recordChanges={recordChanges}
        setDeleteConfirm={setDeleteConfirm}
        setRepayForm={setRepayForm}
        setRepayOpen={setRepayOpen}
        statusFilter={statusFilter}
      />

      <FactoryEmployeeAdvancesTabDialog
        addForm={addForm}
        addMutation={addMutation}
        addOpen={addOpen}
        cashAccounts={cashAccounts}
        employees={employees}
        setAddOpen={setAddOpen}
      />

      <FactoryEmployeeRepaymentDialog
        cashAccounts={cashAccounts}
        repayForm={repayForm}
        repayMutation={repayMutation}
        repayOpen={repayOpen}
        setRepayOpen={setRepayOpen}
      />

      <ConfirmDialog
        open={!!deleteConfirm}
        onOpenChange={(open) => !open && setDeleteConfirm(null)}
        tone="destructive"
        title={t("factory-payroll.deleteAdvance")}
        description={tNode("factory-payroll.thisWillPermanentlyDelete", {
          deleteConfirm: deleteConfirm && fmt(deleteConfirm.amount),
          firstName: deleteConfirm?.firstName,
          lastName: deleteConfirm?.lastName,
        })}
        confirmText={t("factory-payroll.delete")}
        cancelText={t("factory-payroll.cancel")}
        confirmButtonTestId="button-confirm-delete-advance"
        loading={deleteMutation.isPending}
        onConfirm={async () => {
          if (deleteConfirm) await deleteMutation.mutateAsync(deleteConfirm.id);
        }}
      />
    </div>
  );
}

function AdvanceStatusOptions() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <SelectContent>
      <SelectItem value="all">{t("factory-payroll.all")}</SelectItem>
      <SelectItem value="open">{t("factory-payroll.open")}</SelectItem>
      <SelectItem value="paid">{t("factory-payroll.fullyPaid")}</SelectItem>
    </SelectContent>
  );
}

function EmployeeAdvancesSection({
  advances,
}: {
  advances: ReturnType<typeof useFactoryEmployeeAdvancesTabState>["advances"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <RowsExportMenu
      title={t("factory-payroll.employeeAdvances")}
      rows={advances}
      columns={[
        { header: t("factory-payroll.employee"), value: (adv) => `${adv.firstName} ${adv.lastName}` },
        { header: t("factory-payroll.date"), value: (adv) => adv.advanceDate },
        {
          header: t("factory-payroll.amountUsd"),
          value: (adv) => parseFloat(String(adv.amount ?? 0)),
          type: "number",
        },
        {
          header: t("factory-payroll.remainingUsd"),
          value: (adv) => (adv.fullyPaid ? null : parseFloat(String(adv.remainingBalance ?? 0))),
          type: "number",
        },
        {
          header: t("factory-payroll.status"),
          value: (adv) => (adv.fullyPaid ? t("factory-payroll.paid2") : t("factory-payroll.open")),
        },
        { header: t("factory-payroll.notes"), value: (adv) => adv.notes },
      ]}
      resource="factory.payroll"
      size="default"
      data-testid="button-export-employee-advances"
    />
  );
}
