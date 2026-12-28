// Extracted from ./CostCenterReports.tsx
import { formatCount, formatFixed } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { CostCenterReportsSection } from "./useCostCenterReportsState";
import type { Summary } from "@/components/financial/useCostCenterReportsStateHelpers";
import type { Activity } from "@/components/financial/useCostCenterReportsStateHelpers";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import {
  costCenterAccountColumns,
  costCenterCenterColumns,
  costCenterDepartmentColumns,
  costCenterMonthColumns,
  costCenterRuleScope,
} from "./costCenterReportColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";
import { sumRows } from "@/lib/sumRows";

function CentersTable({ summary }: { summary: Summary }) {
  const { t } = useModuleTranslation(financialCatalog);
  const rules = useToolbarColumnRules(
    summary.centers,
    costCenterCenterColumns,
    costCenterRuleScope(summary),
    "cost-center-centers",
    t("financial.centerColumnFilters")
  );
  return (
    <>
      {rules.controls}
      <DataTable
        minimumWidth="700px"
        columns={[
          {
            id: "center",
            header: t("financial.companyCenter"),
            cell: (x) => (
              <>
                <span className="font-medium">
                  {x.code} — {x.name}
                </span>
                <span className="text-xs text-muted-foreground block">{x.companyName}</span>
                {!x.active && <Badge variant="secondary">{t("financial.archivedLabel")}</Badge>}
              </>
            ),
          },
          usdColumn<Summary["centers"][number]>("expense", t("financial.expenseUsd"), (x) => x.expense),
          usdColumn<Summary["centers"][number]>("budget", t("financial.budgetUsd"), (x) => x.budget),
          usdColumn<Summary["centers"][number]>("variance", t("financial.varianceUsd"), (x) => x.variance),
          usdColumn<Summary["centers"][number]>("inventory", t("financial.inventoryUsd"), (x) => x.inventoryCost),
          {
            id: "entries",
            header: t("financial.entries"),
            numeric: true,
            value: (x) => x.entries,
            total: (rows) => formatCount(sumRows(rows, (x) => x.entries)),
          },
        ]}
        rows={rules.filteredRows}
        rowKey={(x) => x.companyId + ":" + x.costCenterId}
      />
    </>
  );
}

function DepartmentsTable({ summary }: { summary: Summary }) {
  const { t } = useModuleTranslation(financialCatalog);
  const rules = useToolbarColumnRules(
    summary.departments,
    costCenterDepartmentColumns,
    costCenterRuleScope(summary),
    "cost-center-departments",
    t("financial.departmentColumnFilters")
  );
  return (
    <>
      {rules.controls}
      <DataTable
        minimumWidth="640px"
        columns={[
          {
            id: "department",
            header: t("financial.departmentParentCenter"),
            cell: (x) => (
              <>
                {x.code} — {x.name}
                <span className="text-xs text-muted-foreground block">{x.companyName}</span>
              </>
            ),
          },
          { id: "members", header: t("financial.members"), numeric: true, value: (x) => x.members },
          usdColumn<Summary["departments"][number]>("expense", t("financial.expenseUsd"), (x) => x.expense),
          usdColumn<Summary["departments"][number]>("budget", t("financial.budgetUsd"), (x) => x.budget),
          usdColumn<Summary["departments"][number]>("variance", t("financial.varianceUsd"), (x) => x.variance),
          usdColumn<Summary["departments"][number]>("inventory", t("financial.inventoryUsd"), (x) => x.inventoryCost),
        ]}
        rows={rules.filteredRows}
        rowKey={(x) => x.companyId + ":" + x.costCenterId}
      />
    </>
  );
}

function MonthsTable({ summary }: { summary: Summary }) {
  const { t } = useModuleTranslation(financialCatalog);
  const rules = useToolbarColumnRules(
    summary.months,
    costCenterMonthColumns,
    costCenterRuleScope(summary),
    "cost-center-months",
    t("financial.monthColumnFilters")
  );
  return (
    <>
      {rules.controls}
      <DataTable
        minimumWidth="640px"
        columns={[
          { id: "month", header: t("financial.month"), value: (x) => x.month },
          usdColumn<Summary["months"][number]>("expense", t("financial.allocatedExpense"), (x) => x.expense),
          usdColumn<Summary["months"][number]>("unallocated", t("financial.unallocated2"), (x) => x.unallocated),
          usdColumn<Summary["months"][number]>("budget", t("financial.budget"), (x) => x.budget),
          usdColumn<Summary["months"][number]>("variance", t("financial.variance"), (x) => x.variance),
          usdColumn<Summary["months"][number]>("inventory", t("financial.inventoryCosts"), (x) => x.inventoryCost),
        ]}
        rows={rules.filteredRows}
        rowKey={(x) => x.month}
      />
    </>
  );
}

function AccountsTable({ summary, consolidated }: { summary: Summary; consolidated: boolean }) {
  const { t } = useModuleTranslation(financialCatalog);
  const rules = useToolbarColumnRules(
    summary.accounts,
    costCenterAccountColumns,
    costCenterRuleScope(summary),
    "cost-center-accounts",
    t("financial.accountColumnFilters")
  );
  return (
    <>
      {rules.controls}
      <DataTable
        minimumWidth="500px"
        columns={[
          {
            id: "account",
            header: t("financial.account"),
            cell: (x) => (
              <>
                {x.accountName} {consolidated && <span className="text-xs text-muted-foreground">({x.companyId})</span>}
              </>
            ),
          },
          usdColumn<Summary["accounts"][number]>("expense", t("financial.expenseUsd"), (x) => x.expense),
          usdColumn<Summary["accounts"][number]>("inventory", t("financial.inventoryUsd"), (x) => x.inventoryCost),
          {
            id: "entries",
            header: t("financial.entries"),
            numeric: true,
            value: (x) => x.entries,
            total: (rows) => formatCount(sumRows(rows, (x) => x.entries)),
          },
        ]}
        rows={rules.filteredRows}
        rowKey={(x) => x.companyId + ":" + (x.accountId ?? "factory")}
      />
    </>
  );
}

export function CostCenterReportsTables({
  view,
  summary,
  consolidated,
  activity,
  activityError,
  activityLoading,
  navigateTo,
}: {
  view: "accounts" | "activity" | "centers" | "departments" | "months";
  summary: Summary;
  consolidated: boolean;
  activity: { activity: Activity[] } | undefined;
  activityError: Error | null;
  activityLoading: boolean;
  navigateTo: (row: Activity) => void;
}) {
  return (
    <div className="max-w-full">
      {view === "centers" && <CentersTable summary={summary} />}
      {view === "departments" && <DepartmentsTable summary={summary} />}
      {view === "months" && <MonthsTable summary={summary} />}
      {view === "accounts" && <AccountsTable summary={summary} consolidated={consolidated} />}
      {view === "activity" && (
        <CostCenterReportsSection
          activity={activity}
          activityError={activityError}
          activityLoading={activityLoading}
          navigateTo={navigateTo}
        />
      )}
    </div>
  );
}

type Amount = string | number | null | undefined;
function usdColumn<Row>(id: string, header: string, read: (row: Row) => Amount): DataTableColumn<Row> {
  return {
    id,
    header,
    numeric: true,
    className: "font-mono",
    value: read,
    format: (value) => formatFixed(value as Amount),
    total: (rows) => formatFixed(sumRows(rows, read)),
  };
}
