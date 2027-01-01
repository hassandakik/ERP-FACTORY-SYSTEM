import { formatDate } from "@/lib/format";
import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
/** BatchRow — payroll batch and worker rows. */
import { useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { ProductionBonusDecisionPanel } from "../../factorypayroll/ProductionBonusDecisionPanel";
import type { BatchRowProps, PayrollRecord } from "../types";
import { STATUS_CONFIG } from "../utils";
import { ViewUsd } from "@/components/ViewUsd";
import { BatchRowActions } from "./BatchRowActions";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { refreshLists } from "@/lib/refreshGroups";
import { DataTable } from "@/components/ui/data-table";
import { batchPayrollAmountColumns, isPayable, paymentColumns, workerColumn } from "./batchPayrollAmountColumns";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

const completedColumns = defineLoadedTableColumns(
  ["worker", "position", "status", "paidOn"] as const,
  labelSet(
    {
      worker: "factory-payroll.worker",
      position: "factory-payroll.position",
      status: "factory-payroll.status",
      paidOn: "factory-payroll.paidOn",
    },
    factoryPayrollText
  ),
  { worker: "text", position: "text", status: "text", paidOn: "date" },
  {
    worker: (r: PayrollRecord) =>
      r.worker?.fullName || factoryPayrollText("factory-payroll.worker2", { workerId: String(r.workerId) }),
    position: (r: PayrollRecord) => r.worker?.position || null,
    status: (r: PayrollRecord) => (STATUS_CONFIG[r.status] || STATUS_CONFIG.DRAFT).label,
    paidOn: (r: PayrollRecord) => r.paidAt?.slice(0, 10) || null,
  }
);

export function BatchRow({
  group,
  expanded,
  toggleGroup,
  selectedIds,
  setSelectedIds,
  setDeleteBatchGroup,
  condensed,
  ...actions
}: BatchRowProps) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  const [bonusPayrollId, setBonusPayrollId] = useState<number | null>(null);
  // View Only / Create Only roles see payroll history without pay, undo or delete.
  const recordChanges = useExistingRecordChangeAccess();
  const isExpanded = expanded.has(group.key);
  const total = group.records.reduce((sum, payroll) => sum + parseFloat(payroll.netSalary || "0"), 0);
  const paidCount = group.records.filter((payroll) => payroll.status === "PAID").length;
  const unpaidCount = group.records.length - paidCount;
  const { selectedCompany } = useCompany();
  // Never filter a batch containing active payment selection candidates.
  const historyOnly = unpaidCount === 0 || !recordChanges.allowed;
  const rules = useToolbarColumnRules(
    historyOnly ? group.records : [],
    completedColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, group.key, historyOnly]),
    "payroll-history-" + group.key,
    t("factory-payroll.payrollHistoryFilters")
  );
  const visibleRecords = historyOnly ? rules.filteredRows : group.records;
  const groupPayable = group.records.filter((payroll) => isPayable(payroll, recordChanges.allowed));
  const allGroupSelected = groupPayable.length > 0 && groupPayable.every((payroll) => selectedIds.has(payroll.id));
  const bonusPayroll = group.records.find((payroll) => payroll.id === bonusPayrollId) ?? null;
  const renderCheckbox = () => (
    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
      <div className="text-end">
        <p className={`font-mono font-bold tabular-nums ${condensed ? "text-xs" : "text-sm"}`}>
          <ViewUsd value={total} />
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {paidCount > 0 && (
            <span className="font-medium text-success-soft-foreground">
              {tNode("factory-payroll.paid", { paidCount })}
            </span>
          )}
          {paidCount > 0 && unpaidCount > 0 && " · "}
          {unpaidCount > 0 && (
            <span className="font-medium text-warning-soft-foreground">
              {tNode("factory-payroll.pending2", { unpaidCount })}
            </span>
          )}
        </p>
      </div>
      {groupPayable.length > 0 && (
        <Checkbox
          checked={allGroupSelected}
          onCheckedChange={(checked) => {
            setSelectedIds((previous) => {
              const next = new Set(previous);
              groupPayable.forEach((payroll) => (checked ? next.add(payroll.id) : next.delete(payroll.id)));
              return next;
            });
          }}
          onClick={(event) => event.stopPropagation()}
          data-testid={`checkbox-group-${group.key}`}
          aria-label={t("factory-payroll.selectAllPayableWorkers")}
        />
      )}
      {recordChanges.allowed && (
        <DeleteBatchReversesAllButton setDeleteBatchGroup={setDeleteBatchGroup} group={group} />
      )}
    </div>
  );
  return (
    <div>
      <div
        className={`group flex cursor-pointer items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 ${isExpanded ? "bg-muted/20" : ""}`}
        {...activationProps(() => toggleGroup(group.key), { role: null })}
        data-testid={`group-${group.key}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted/70 text-muted-foreground transition-colors group-hover:bg-brand/10 group-hover:text-brand-soft-foreground">
            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
          </span>
          <div className="min-w-0">
            <p
              className={`flex flex-wrap items-center gap-2 font-semibold tracking-tight ${condensed ? "text-xs" : "text-sm"}`}
            >
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
              {formatDate(group.periodStart)} – {formatDate(group.periodEnd)}
            </p>
            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              {tNode("factory-payroll.workers", { count: group.records.length })}
            </p>
          </div>
        </div>
        {renderCheckbox()}
      </div>

      {isExpanded && (
        <div className="overflow-x-auto border-t border-border/60 bg-background/50">
          {historyOnly && <div className="px-3 pt-2">{rules.controls}</div>}
          <DataTable
            columns={[
              {
                id: "select",
                header: "",
                label: t("factory-payroll.select"),
                width: "2.5rem",
                phone: "actions",
                headerClassName: "ps-8",
                className: "ps-8",
                cell: (payroll) => {
                  if (!isPayable(payroll, recordChanges.allowed)) return null;
                  return (
                    <Checkbox
                      checked={selectedIds.has(payroll.id)}
                      onCheckedChange={() =>
                        setSelectedIds((previous) => {
                          const next = new Set(previous);
                          if (next.has(payroll.id)) next.delete(payroll.id);
                          else next.add(payroll.id);
                          return next;
                        })
                      }
                      aria-label={t("factory-payroll.select")}
                      data-testid={`checkbox-payroll-${payroll.id}`}
                    />
                  );
                },
              },
              workerColumn(t),
              ...batchPayrollAmountColumns(t, fmt, setBonusPayrollId),
              ...paymentColumns(t),
              {
                id: "actions",
                header: "",
                label: t("factory-payroll.actions"),
                phone: "actions",
                cell: (payroll) => (
                  <BatchRowActions
                    payroll={payroll}
                    canPay={isPayable(payroll, recordChanges.allowed)}
                    recordChanges={recordChanges}
                    setBonusPayrollId={setBonusPayrollId}
                    {...actions}
                  />
                ),
              },
            ]}
            rows={visibleRecords}
            rowKey={(payroll) => payroll.id}
            rowProps={(payroll) => ({
              className: "transition-colors hover:bg-muted/30",
              "data-testid": `row-payroll-${payroll.id}`,
            })}
            emptyMessage={t("factory-payroll.noPayrollRecordsMatch")}
            minimumWidth="76rem"
            scrollLabel={t("factory-payroll.payrollBatchWorkers")}
            wrapperClassName="rounded-none border-0"
          />
        </div>
      )}

      <BatchProductionBonusDialog {...{ bonusPayrollId, setBonusPayrollId, bonusPayroll }} />
    </div>
  );
}

function DeleteBatchReversesAllButton({
  setDeleteBatchGroup,
  group,
}: {
  setDeleteBatchGroup: BatchRowProps["setDeleteBatchGroup"];
  group: BatchRowProps["group"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-9 w-9 text-muted-foreground hover:text-destructive"
      onClick={(event) => {
        event.stopPropagation();
        setDeleteBatchGroup(group);
      }}
      data-testid={`button-delete-batch-${group.key}`}
      title={t("factory-payroll.deleteBatchReversesAll")}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function BatchProductionBonusDialog({
  bonusPayrollId,
  setBonusPayrollId,
  bonusPayroll,
}: {
  bonusPayrollId: number | null;
  setBonusPayrollId: (id: number | null) => void;
  bonusPayroll: PayrollRecord | null;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog open={bonusPayrollId !== null} onOpenChange={(open) => !open && setBonusPayrollId(null)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="dialog-production-bonus-review">
        <DialogHeader>
          <DialogTitle>{t("factory-payroll.productionBonusReview")}</DialogTitle>
        </DialogHeader>
        {bonusPayroll && (
          <ProductionBonusDecisionPanel
            payrollId={bonusPayroll.id}
            payrollStatus={bonusPayroll.status}
            onChanged={() => refreshLists([["/api/factory/payrolls"]])}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
