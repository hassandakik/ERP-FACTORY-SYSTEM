import {
  Play,
  CheckCircle2,
  Clock,
  DollarSign,
  ChevronDown,
  ChevronRight,
  Users,
  CalendarDays,
  ShieldCheck,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import { BatchRow } from "./BatchRow";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import { ViewUsd } from "@/components/ViewUsd";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

export function PayrollOverview({ payroll }: { payroll: FactoryPayrollState }) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    formatDisplayDate,
    setRunOpen,
    setPayOpen,
    setPayTargetId,
    setPayCashAccountId,
    selectedIds,
    setSelectedIds,
    setBulkPayOpen,
    setUndoTargetId,
    setDeleteTargetId,
    setDeleteBatchGroup,
    showCompletedBatches,
    setShowCompletedBatches,
    projectionPeriod,
    setProjectionPeriod,
    setRepairOpen,
    setRepairResult,
    setFixAcctOpen,
    setFixAcctTargetId,
    setFixAcctCashId,
    expandedGroups,
    isDeveloper,
    payrolls,
    isLoading,
    projectionTotal,
    payrollGroups,
    toggleGroup,
    stats,
    activeGroups,
    completedGroups,
  } = payroll;
  const recordChanges = useExistingRecordChangeAccess();
  const renderShieldCheck = () => (
    <div className="flex items-center justify-between flex-wrap gap-3 rounded-xl px-0.5">
      <p className="text-xs text-muted-foreground">
        {factoryPayrollText("factory-payroll.recordCount", { count: payrolls?.length ?? 0 })} ·{" "}
        {factoryPayrollText("factory-payroll.batchCount", { count: payrollGroups.length })}
      </p>
      <div className="flex gap-2 flex-wrap">
        {selectedIds.size > 0 && recordChanges.allowed && (
          <Button variant="outline" onClick={() => setBulkPayOpen(true)} data-testid="button-bulk-pay">
            <DollarSign className="h-4 w-4 me-2" />
            {tNode("factory-payroll.paySelected", { size: selectedIds.size })}
          </Button>
        )}
        {isDeveloper && recordChanges.allowed && (
          <Button
            size="icon"
            variant="ghost"
            onClick={() => {
              setRepairResult(null);
              setRepairOpen(true);
            }}
            data-testid="button-repair-ledger"
            title={t("factory-payroll.repairLedgerRemoveStale")}
          >
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          </Button>
        )}
        {!recordChanges.isCreateOnly && (
          <Button
            className="rounded-xl bg-blue-600 px-5 font-semibold shadow-sm shadow-blue-500/20 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
            onClick={() => setRunOpen(true)}
            data-testid="button-run-payroll"
          >
            <Play className="h-4 w-4 me-2" />
            {t("factory-payroll.runPayroll")}
          </Button>
        )}
      </div>
    </div>
  );
  const renderChevronRight = () => (
    <div className={activeGroups.length > 0 ? "border-t border-border/60" : ""}>
      <button
        className="flex w-full items-center gap-2 px-4 py-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        onClick={() => setShowCompletedBatches((v) => !v)}
        data-testid="toggle-completed-batches"
      >
        {showCompletedBatches ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        )}
        <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground" />
        {tNode("factory-payroll.completedBatches", { count: completedGroups.length })}
      </button>
      {showCompletedBatches && (
        <div className="divide-y divide-border/60 bg-muted/15">
          {completedGroups.map((group) => (
            <BatchRow
              key={group.key}
              group={group}
              expanded={expandedGroups}
              toggleGroup={toggleGroup}
              selectedIds={selectedIds}
              setSelectedIds={setSelectedIds}
              setPayTargetId={setPayTargetId}
              setPayCashAccountId={setPayCashAccountId}
              setPayOpen={setPayOpen}
              setFixAcctTargetId={setFixAcctTargetId}
              setFixAcctCashId={setFixAcctCashId}
              setFixAcctOpen={setFixAcctOpen}
              setUndoTargetId={setUndoTargetId}
              setDeleteTargetId={setDeleteTargetId}
              setDeleteBatchGroup={setDeleteBatchGroup}
              formatDisplayDate={formatDisplayDate}
              condensed
              isDeveloper={isDeveloper}
            />
          ))}
        </div>
      )}
    </div>
  );
  return (
    <>
      {/* Presentation-only metrics: all values still come from the existing payroll model. */}
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="payroll-summary">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-28 rounded-2xl" />)
        ) : (
          <>
            <div className="flex min-h-28 min-w-0 items-center gap-3 rounded-2xl border border-indigo-200/60 bg-indigo-50/70 p-4 shadow-sm dark:border-indigo-400/20 dark:bg-blue-500/20 ">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                <Users className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{t("factory-payroll.workersOnPayroll")}</p>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums" data-testid="stat-workers">
                  {stats.uniqueWorkers}
                </p>
              </div>
            </div>

            <div className="flex min-h-28 min-w-0 items-center gap-3 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-sm dark:bg-slate-900/70">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground dark:bg-white/[0.07]">
                <Layers className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{t("factory-payroll.batches")}</p>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{payrollGroups.length}</p>
              </div>
            </div>

            <div className="flex min-h-28 min-w-0 items-center gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/70 p-4 shadow-sm dark:border-amber-400/20 dark:bg-amber-500/15 ">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
                <Clock className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{t("factory-payroll.pending3")}</p>
                <p
                  className="mt-1 font-mono text-xl font-bold tracking-tight tabular-nums text-warning-soft-foreground"
                  data-testid="stat-pending"
                >
                  <ViewUsd value={stats.pending} />
                </p>
              </div>
            </div>

            <div className="flex min-h-28 min-w-0 items-center gap-3 rounded-2xl border border-emerald-200/70 bg-emerald-50/70 p-4 shadow-sm dark:border-emerald-400/20 dark:bg-emerald-500/15 ">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">{t("factory-payroll.totalPaid")}</p>
                <p
                  className="mt-1 font-mono text-xl font-bold tracking-tight tabular-nums text-success-soft-foreground"
                  data-testid="stat-paid"
                >
                  <ViewUsd value={stats.paid} />
                </p>
              </div>
            </div>

            <div
              className="flex min-h-28 min-w-0 flex-col justify-center gap-2 rounded-2xl border border-border/70 bg-card/90 p-4 shadow-sm dark:border-blue-400/20 dark:bg-blue-500/10 "
              data-testid="stat-projection"
            >
              <div className="flex min-w-0 items-center gap-2">
                <CalendarDays className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <Select
                  value={projectionPeriod}
                  onValueChange={(v) => setProjectionPeriod(v as typeof projectionPeriod)}
                >
                  <SelectTrigger
                    className="h-8 min-w-0 w-auto max-w-full gap-2 rounded-lg border-border/60 bg-background/70 px-2 text-xs font-semibold shadow-none focus:ring-1"
                    data-testid="select-projection-period"
                    aria-label={t("factory-payroll.payrollProjectionPeriod")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">{t("factory-payroll.daily")}</SelectItem>
                    <SelectItem value="weekly">{t("factory-payroll.weekly")}</SelectItem>
                    <SelectItem value="biweekly">{t("factory-payroll.biWeekly")}</SelectItem>
                    <SelectItem value="monthly">{t("factory-payroll.monthly")}</SelectItem>
                  </SelectContent>
                </Select>
                <span className="ms-auto text-xs text-muted-foreground">{t("factory-payroll.total")}</span>
              </div>
              {/* Keep the previous valid amount visible during refetches, never replace it with flashing dots. */}
              <p
                className="min-h-7 truncate font-mono text-xl font-bold tracking-tight tabular-nums text-blue-700 dark:text-blue-300"
                data-testid="stat-projection-total"
                aria-live="polite"
              >
                {projectionTotal === undefined ? "—" : <ViewUsd value={projectionTotal} />}
              </p>
            </div>
          </>
        )}
      </div>
      {/* Filter / actions row */}
      {renderShieldCheck()}

      {/* Records list */}
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card/75 shadow-sm dark:border-white/10 dark:bg-slate-950/30">
        {isLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : payrollGroups.length === 0 ? (
          <NoPayrollRecordsYetSection />
        ) : (
          <div>
            {/* ── Active batches (any pending records) ── */}
            {activeGroups.length === 0 && completedGroups.length > 0 && (
              <div className="text-center py-10 text-muted-foreground text-sm">
                {t("factory-payroll.allBatchesAreFully")}
              </div>
            )}
            <div className="divide-y divide-border/60">
              {activeGroups.map((group) => (
                <BatchRow
                  key={group.key}
                  group={group}
                  expanded={expandedGroups}
                  toggleGroup={toggleGroup}
                  selectedIds={selectedIds}
                  setSelectedIds={setSelectedIds}
                  setPayTargetId={setPayTargetId}
                  setPayCashAccountId={setPayCashAccountId}
                  setPayOpen={setPayOpen}
                  setFixAcctTargetId={setFixAcctTargetId}
                  setFixAcctCashId={setFixAcctCashId}
                  setFixAcctOpen={setFixAcctOpen}
                  setUndoTargetId={setUndoTargetId}
                  setDeleteTargetId={setDeleteTargetId}
                  setDeleteBatchGroup={setDeleteBatchGroup}
                  formatDisplayDate={formatDisplayDate}
                  isDeveloper={isDeveloper}
                />
              ))}
            </div>
            {/* ── Completed batches (all paid) ── */}
            {completedGroups.length > 0 && renderChevronRight()}
          </div>
        )}
      </div>
    </>
  );
}

function NoPayrollRecordsYetSection() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <EmptyState
      icon={DollarSign}
      title={t("factory-payroll.noPayrollRecordsYet")}
      description={t("factory-payroll.clickRunPayrollTo")}
      className="rounded-none border-0 bg-transparent py-14"
    />
  );
}
