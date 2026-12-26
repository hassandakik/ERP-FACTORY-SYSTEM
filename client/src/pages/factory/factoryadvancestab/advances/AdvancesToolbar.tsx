import type { AdvanceRecord } from "@/pages/factory/factoryadvancestab/types";
// Extracted from ./AdvancesPanel.tsx to keep that module under the source-size cap.
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  Plus,
  RotateCcw,
  SearchCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useAdvancesPanelState } from "./useAdvancesPanelState";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function AdvancesToolbar({
  canChangeExistingRecords,
  filterStatus,
  filterWorker,
  filtered,
  formatDate,
  setAddOpen,
  setBulkOpen,
  setCashAdjOpen,
  setFilterStatus,
  setFilterWorker,
  setPostAccountingOpen,
  setReconcileOpen,
  setRepayAuditOpen,
  setRepayByMonthOpen,
  workers,
}: Pick<
  ReturnType<typeof useAdvancesPanelState>,
  | "canChangeExistingRecords"
  | "filterStatus"
  | "filterWorker"
  | "filtered"
  | "formatDate"
  | "setAddOpen"
  | "setBulkOpen"
  | "setCashAdjOpen"
  | "setFilterStatus"
  | "setFilterWorker"
  | "setPostAccountingOpen"
  | "setReconcileOpen"
  | "setRepayAuditOpen"
  | "setRepayByMonthOpen"
  | "workers"
>) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <AdvancesFilters
        filterStatus={filterStatus}
        filterWorker={filterWorker}
        setFilterStatus={setFilterStatus}
        setFilterWorker={setFilterWorker}
        workers={workers}
      />
      <div className="ms-auto flex items-center gap-2 flex-wrap">
        <WorkerAdvancesSection filtered={filtered} formatDate={formatDate} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" data-testid="button-advances-actions">
              {mt("factory-payroll.actions")} <ChevronDown className="h-4 w-4 ms-2" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {canChangeExistingRecords && (
              <DropdownMenuItem onClick={() => setRepayByMonthOpen(true)} data-testid="button-repay-by-month">
                <CalendarDays className="h-4 w-4" />
                {mt("factory-payroll.repayByMonth")}
              </DropdownMenuItem>
            )}
            {canChangeExistingRecords && (
              <DropdownMenuItem onClick={() => setPostAccountingOpen(true)} data-testid="button-post-accounting">
                <BookOpen className="h-4 w-4" />
                {mt("factory-payroll.postAccounting")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setRepayAuditOpen(true)} data-testid="button-repayment-audit">
              <SearchCheck className="h-4 w-4" />
              {mt("factory-payroll.repaymentAudit")}
            </DropdownMenuItem>
            {canChangeExistingRecords && (
              <DropdownMenuItem onClick={() => setCashAdjOpen(true)} data-testid="button-cash-adjustment">
                <SlidersHorizontal className="h-4 w-4" />
                {mt("factory-payroll.cashAdjustment")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setReconcileOpen(true)} data-testid="button-reconcile-advances">
              <RotateCcw className="h-4 w-4" />
              {mt("factory-payroll.reconcileBalances")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {canChangeExistingRecords && (
          <>
            <Button variant="outline" onClick={() => setBulkOpen(true)} data-testid="button-bulk-advance">
              <Users className="h-4 w-4 me-2" />
              {mt("factory-payroll.bulkAdvance")}
            </Button>
            <Button onClick={() => setAddOpen(true)} data-testid="button-add-advance">
              <Plus className="h-4 w-4 me-2" />
              {mt("factory-payroll.addAdvance")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** The worker and status filters, labelled for screen readers. */
function AdvancesFilters({
  filterStatus,
  filterWorker,
  setFilterStatus,
  setFilterWorker,
  workers,
}: Pick<
  ReturnType<typeof useAdvancesPanelState>,
  "filterStatus" | "filterWorker" | "setFilterStatus" | "setFilterWorker" | "workers"
>) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  const { t } = useApplicationLanguage();
  return (
    <>
      <Select value={filterWorker} onValueChange={setFilterWorker}>
        <SelectTrigger
          className="w-48"
          data-testid="select-filter-worker"
          aria-label={t("factory.advances.workerFilter")}
        >
          <SelectValue placeholder={mt("factory-payroll.allWorkers")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("factory-payroll.allWorkers")}</SelectItem>
          {(workers || []).map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>
              {w.fullName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filterStatus} onValueChange={setFilterStatus}>
        <SelectTrigger
          className="w-40"
          data-testid="select-filter-status"
          aria-label={t("factory.advances.statusFilter")}
        >
          <SelectValue placeholder={mt("factory-payroll.allStatus")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("factory-payroll.allStatus")}</SelectItem>
          <SelectItem value="outstanding">{mt("factory-payroll.outstanding")}</SelectItem>
          <SelectItem value="paid">{mt("factory-payroll.fullyPaid")}</SelectItem>
        </SelectContent>
      </Select>
    </>
  );
}

function WorkerAdvancesSection({
  filtered,
  formatDate,
}: {
  filtered: AdvanceRecord[];
  formatDate: (val: string | null | undefined) => string;
}) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <RowsExportMenu
      title={mt("factory-payroll.workerAdvances")}
      rows={filtered}
      columns={[
        { header: mt("factory-payroll.worker"), value: (adv) => adv.workerName },
        { header: mt("factory-payroll.date"), value: (adv) => formatDate(adv.advanceDate) },
        { header: mt("factory-payroll.amountUsd"), value: (adv) => parseFloat(adv.amount || "0"), type: "number" },
        {
          header: mt("factory-payroll.remainingUsd"),
          value: (adv) => parseFloat(adv.remainingBalance || "0"),
          type: "number",
        },
        {
          header: mt("factory-payroll.type"),
          value: (adv) =>
            adv.repaymentType === "manual_repayment" ? mt("factory-payroll.loan") : mt("factory-payroll.salaryDed"),
        },
        {
          header: mt("factory-payroll.status"),
          value: (adv) => (adv.fullyPaid ? mt("factory-payroll.paid2") : mt("factory-payroll.outstanding")),
        },
        { header: mt("factory-payroll.notes"), value: (adv) => adv.notes },
      ]}
      resource="factory.payroll"
      size="default"
      data-testid="button-export-advances"
    />
  );
}
