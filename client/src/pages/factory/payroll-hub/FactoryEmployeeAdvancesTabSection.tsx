import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryEmployeeAdvancesTab.tsx to keep that module under the source-size cap.
import { Banknote, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { today } from "./FactoryEmployeeAdvancesTabTypes";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useFactoryEmployeeAdvancesTabState } from "./useFactoryEmployeeAdvancesTabState";
import { ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";

type Row = ReturnType<typeof useFactoryEmployeeAdvancesTabState>["advances"][number];
const columns = defineLoadedTableColumns(
  ["employee", "date", "status"] as const,
  labelSet(
    { employee: "factory-payroll.employee", date: "factory-payroll.date", status: "factory-payroll.status" },
    factoryPayrollText
  ),
  { employee: "text", date: "date", status: "text" },
  {
    employee: (r: Row) => [r.firstName, r.lastName].filter(Boolean).join(" ") || null,
    date: (r: Row) => r.advanceDate?.slice(0, 10) || null,
    status: (r: Row) =>
      r.fullyPaid ? factoryPayrollText("factory-payroll.paid2") : factoryPayrollText("factory-payroll.open"),
  }
);

export function FactoryEmployeeAdvancesTabSection({
  refetch,
  isError,
  advancesData,
  advances,
  empFilter,
  isLoading,
  recordChanges,
  setDeleteConfirm,
  setRepayForm,
  setRepayOpen,
  statusFilter,
}: Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  | "advances"
  | "empFilter"
  | "isLoading"
  | "recordChanges"
  | "setDeleteConfirm"
  | "setRepayForm"
  | "setRepayOpen"
  | "statusFilter"
  | "advancesData"
  | "isError"
  | "refetch"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    isLoading || isError ? [] : advances,
    columns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, empFilter, statusFilter]),
    "employee-advances",
    t("factory-payroll.advanceColumnFilters")
  );
  const shown = isError ? advances : rules.filteredRows;
  const fmtUsd = useDisplayUsdFormatter();
  const failed = isError && !advancesData;
  return (
    <div className="border rounded-xl overflow-x-auto">
      <div className="px-3 pt-2">{rules.controls}</div>
      <DataTable
        columns={employeeAdvanceColumns(fmtUsd, { recordChanges, setRepayOpen, setRepayForm, setDeleteConfirm })}
        rows={failed ? [] : shown}
        rowKey={(adv) => adv.id}
        rowProps={(adv) => ({ className: "hover:bg-muted/40", "data-testid": `row-advance-${adv.id}` })}
        loading={isLoading}
        emptyMessage={
          failed ? (
            <ErrorState
              onAction={() => void refetch()}
              actionLabel={t("factory-payroll.tryAgain")}
              className="border-0"
            />
          ) : (
            <NoEmployeeAdvances filtered={rules.active} narrowed={statusFilter !== "all" || empFilter !== "all"} />
          )
        }
      />
    </div>
  );
}

function NoEmployeeAdvances({ filtered, narrowed }: { filtered: boolean; narrowed: boolean }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <Banknote className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium text-foreground">
        {filtered ? t("factory-payroll.noAdvancesMatchThe") : t("factory-payroll.noAdvancesFound")}
      </p>
      <p className="text-xs text-muted-foreground">
        {narrowed ? t("factory-payroll.tryAdjustingYourFilters") : t("factory-payroll.addAnAdvanceTo")}
      </p>
    </div>
  );
}

type AdvanceActionsContext = Pick<
  ReturnType<typeof useFactoryEmployeeAdvancesTabState>,
  "recordChanges" | "setRepayOpen" | "setRepayForm" | "setDeleteConfirm"
>;

function employeeAdvanceColumns(
  fmtUsd: ReturnType<typeof useDisplayUsdFormatter>,
  actions: AdvanceActionsContext
): DataTableColumn<Row>[] {
  return [
    {
      id: "employee",
      header: factoryPayrollText("factory-payroll.employee"),
      className: "font-medium",
      cell: (adv) => (
        <>
          {adv.firstName} {adv.lastName}
        </>
      ),
    },
    {
      id: "date",
      header: factoryPayrollText("factory-payroll.date"),
      className: "text-sm text-muted-foreground",
      cell: (adv) => adv.advanceDate,
    },
    {
      id: "amount",
      header: factoryPayrollText("factory-payroll.amount"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (adv) => fmtUsd(adv.amount),
      total: (rows) => fmtUsd(sumRows(rows, (adv) => adv.amount)),
    },
    {
      id: "remaining",
      header: factoryPayrollText("factory-payroll.remaining2"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (adv) =>
        adv.fullyPaid ? (
          <span className="text-muted-foreground/40">—</span>
        ) : (
          <span className="text-warning-soft-foreground">{fmtUsd(adv.remainingBalance)}</span>
        ),
      total: (rows) => fmtUsd(sumRows(rows, (adv) => (adv.fullyPaid ? 0 : adv.remainingBalance))),
    },
    {
      id: "status",
      header: factoryPayrollText("factory-payroll.status"),
      cell: (adv) => (
        <Badge
          variant="secondary"
          className={`text-xs no-default-active-elevate ${
            adv.fullyPaid
              ? "bg-success-soft text-success-soft-foreground"
              : "bg-warning-soft text-warning-soft-foreground"
          }`}
        >
          {adv.fullyPaid ? factoryPayrollText("factory-payroll.paid2") : factoryPayrollText("factory-payroll.open")}
        </Badge>
      ),
    },
    {
      id: "notes",
      header: factoryPayrollText("factory-payroll.notes"),
      className: "text-sm text-muted-foreground max-w-32 truncate",
      cell: (adv) => adv.notes || "—",
    },
    {
      id: "actions",
      header: "",
      label: factoryPayrollText("factory-payroll.actions"),
      headerClassName: "w-24",
      phone: "actions",
      cell: (adv) => <EmployeeAdvanceActions adv={adv} {...actions} />,
    },
  ];
}

function EmployeeAdvanceActions({
  adv,
  recordChanges,
  setRepayOpen,
  setRepayForm,
  setDeleteConfirm,
}: AdvanceActionsContext & { adv: Row }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  if (!recordChanges.allowed) return null;
  return (
    <div className="flex gap-1 justify-end">
      {!adv.fullyPaid && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setRepayOpen(adv);
            setRepayForm({
              repaymentDate: today(),
              amount: adv.remainingBalance,
              cashAccountId: "",
              notes: "",
            });
          }}
          data-testid={`button-repay-${adv.id}`}
        >
          <RotateCcw className="h-3 w-3 me-1" /> {t("factory-payroll.repay")}
        </Button>
      )}
      <Button
        aria-label={t("factory-payroll.delete")}
        size="icon"
        variant="ghost"
        onClick={() => setDeleteConfirm(adv)}
        data-testid={`button-delete-advance-${adv.id}`}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>
  );
}
