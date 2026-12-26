// Extracted from ./CompactRunPayrollSelection.tsx
import type { Employee } from "@/components/erprunpayroll/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { NativeSalaryDisplay } from "@/pages/payroll/NativeSalaryDisplay";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";

import type { useERPRunPayrollModel } from "./useERPRunPayrollModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText, PayrollMessage } from "@/i18n/catalog/payroll";

type CompactRunPayrollSelectionRow = {
  id: number;
  worker: Employee;
  fullName: string;
  salary: number;
  advanceBalance: number;
  selected: boolean;
};

const ACTIONS_HEADING = (
  <span className="sr-only">
    <PayrollMessage k="payroll.actions" />
  </span>
);

type PayrollModel = ReturnType<typeof useERPRunPayrollModel>;

type GroupKey = number | "ungrouped";

export interface CompactRunPayrollSelectionProps {
  model: PayrollModel;
}

const WORKER_TO_DEPARTMENT_COLUMNS: DataTableColumn<CompactRunPayrollSelectionRow>[] = [
  {
    id: "worker",
    get header() {
      return payrollText("payroll.worker");
    },
    headerClassName: "min-w-[220px]",
    phone: "title",
    cell: ({ worker, fullName }) => (
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{fullName}</p>
        {worker.code && <p className="mt-0.5 text-xs text-muted-foreground">{worker.code}</p>}
      </div>
    ),
  },
  {
    id: "department",
    get header() {
      return payrollText("payroll.department");
    },
    headerClassName: "min-w-[150px]",
    className: "text-sm text-muted-foreground",
    cell: ({ worker }) => worker.department || "—",
  },
];

const STATUS_COLUMN: DataTableColumn<CompactRunPayrollSelectionRow> = {
  id: "status",
  get header() {
    return payrollText("payroll.status");
  },
  align: "center",
  headerClassName: "w-28",
  cell: ({ worker }) => (
    <Badge variant={worker.active ? "outline" : "secondary"} className="text-[11px] no-default-active-elevate">
      {worker.active ? <PayrollMessage k="payroll.active" /> : <PayrollMessage k="payroll.inactive" />}
    </Badge>
  ),
};

export function useCompactRunPayrollSelectionState({ model }: Pick<CompactRunPayrollSelectionProps, "model">) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const {
    searchQuery,
    setSearchQuery,
    selectedWorkers,
    previewDate,
    setPreviewDate,
    payrollRuns,
    workers,
    workerGroups,
    ungroupedWorkers,
    advanceBalanceByEmployee,
    filtered,
    workerById,
    toggleWorker,
    toggleGroupSelection,
    enterPreview,
    isLoading,
    totalSelectedBase,
    formatAmount,
    setActiveTab,
    setStep,
  } = model;

  // Intentionally start every group collapsed. The old page defaulted all
  // groups open, which made large payrolls render as a wall of worker cards.
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const draftCount = useMemo(() => payrollRuns.filter((run) => run.status === "DRAFT").length, [payrollRuns]);
  const visibleWorkerCount = useMemo(
    () => workers.filter((worker) => filtered.has(worker.id)).length,
    [workers, filtered]
  );

  const toggleExpanded = (key: GroupKey) => {
    const normalized = String(key);
    setExpandedGroups((previous) => ({ ...previous, [normalized]: !previous[normalized] }));
  };

  const renderGroup = (label: string, memberIds: number[], groupKey: GroupKey) => {
    const visibleIds = memberIds.filter((id) => filtered.has(id) && workerById[id]);
    if (visibleIds.length === 0) return null;

    const expanded = expandedGroups[String(groupKey)] === true;
    const selectedVisible = visibleIds.filter((id) => selectedWorkers.has(id));
    const allVisibleSelected = visibleIds.every((id) => selectedWorkers.has(id));
    const groupBase = visibleIds.reduce((sum, id) => sum + parseFloat(workerById[id]?.monthlySalary || "0"), 0);

    return (
      <section key={groupKey} className="overflow-hidden border-b last:border-b-0">
        <div className="flex min-h-14 items-center gap-3 bg-muted/20 px-3 sm:px-4">
          <button
            type="button"
            onClick={() => toggleExpanded(groupKey)}
            className="flex min-w-0 flex-1 items-center gap-3 py-3 text-start transition-colors hover:text-primary"
            data-testid={`group-toggle-${groupKey}`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-background">
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {tNode("payroll.workersSelected", { count: visibleIds.length, count2: selectedVisible.length })}
              </span>
            </span>
          </button>

          <div className="hidden items-center gap-6 text-end md:flex">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("payroll.salary")}
              </p>
              <p className="text-sm font-semibold tabular-nums">{formatAmount(groupBase)}</p>
            </div>
            <div className="w-24">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t("payroll.selected")}
              </p>
              <p className="text-sm font-semibold tabular-nums">{selectedVisible.length}</p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            onClick={() => toggleGroupSelection(visibleIds)}
            data-testid={`group-select-all-${groupKey}`}
          >
            {allVisibleSelected ? t("payroll.deselectAll") : t("payroll.selectAll")}
          </Button>
        </div>

        {expanded && (
          <div className="overflow-x-auto bg-background">
            <DataTable
              columns={[
                {
                  id: "actionsHeading",
                  header: ACTIONS_HEADING,
                  headerClassName: "w-12",
                  cellProps: () => ({ onClick: (event) => event.stopPropagation() }),
                  phone: "field",
                  cell: ({ id, fullName, selected }) => (
                    <Checkbox
                      checked={selected}
                      onCheckedChange={() => toggleWorker(id)}
                      aria-label={t("payroll.selectByFullName", { fullName })}
                      data-testid={`checkbox-worker-${id}`}
                    />
                  ),
                },
                ...WORKER_TO_DEPARTMENT_COLUMNS,
                {
                  id: "salary",
                  header: t("payroll.salary"),
                  numeric: true,
                  headerClassName: "w-32",
                  className: "text-sm font-medium",
                  cell: ({ worker, salary }) =>
                    worker.monthlySalaryZmw != null ? <NativeSalaryDisplay employee={worker} /> : formatAmount(salary),
                },
                {
                  id: "advance",
                  header: t("payroll.advance2"),
                  numeric: true,
                  headerClassName: "w-36",
                  className: "text-sm",
                  cell: ({ advanceBalance }) =>
                    advanceBalance > 0 ? (
                      <span className="font-medium text-warning-soft-foreground">-{formatAmount(advanceBalance)}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    ),
                },
                STATUS_COLUMN,
              ]}
              rows={visibleIds.map((id) => {
                const worker = workerById[id];
                const fullName = [worker.firstName, worker.lastName].filter(Boolean).join(" ");
                const salary = parseFloat(worker.monthlySalary || "0");
                const advanceBalance = advanceBalanceByEmployee[id] || 0;
                const selected = selectedWorkers.has(id);
                return { id, worker, fullName, salary, advanceBalance, selected };
              })}
              rowKey={({ id }) => id}
              onRowClick={({ id }) => toggleWorker(id)}
              rowProps={({ id, selected }) => ({
                className: `cursor-pointer ${selected ? "bg-primary/6 hover:bg-primary/8" : "hover:bg-muted/25"}`,
                "data-testid": `row-worker-${id}`,
              })}
            />
          </div>
        )}
      </section>
    );
  };
  return {
    isLoading,
    setActiveTab,
    setStep,
    searchQuery,
    setSearchQuery,
    previewDate,
    setPreviewDate,
    enterPreview,
    selectedWorkers,
    formatAmount,
    totalSelectedBase,
    workerGroups,
    ungroupedWorkers,
    filtered,
    draftCount,
    visibleWorkerCount,
    renderGroup,
  };
}
