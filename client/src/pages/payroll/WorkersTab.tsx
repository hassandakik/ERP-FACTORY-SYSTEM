import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-state";
import { Badge } from "@/components/ui/badge";
import { Plus, Search, Users } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "./payrollTypes";
import type { WorkerPaymentSelection } from "./useWorkerPayments";
import type { WorkerGroupActions } from "./useWorkerGroups";
import type { WorkerRowCallbacks } from "./WorkerRowActions";
import { WorkersTable } from "./WorkersTable";
import { WorkersTabStats } from "./WorkersTabStats";
import { WorkersTabToolbar } from "./WorkersTabToolbar";
import { WorkersTabGroupSection } from "./WorkersTabGroupSection";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export interface WorkersTabProps {
  workerStaff: Employee[];
  workerGroups: WorkerGroup[];
  ungroupedWorkers: Employee[];
  payments: WorkerPaymentSelection;
  rowActions: WorkerRowCallbacks;
  groupActions: Pick<WorkerGroupActions, "openCreateWorkerGroup" | "openWorkerGroupManager" | "deleteWorkerGroup">;
  onNewWorker: () => void;
  /** False for View Only and Create Only: hide controls that change existing records. */
  canChangeExistingRecords: boolean;
  canCreate: (method: string, path: string) => boolean;
}

/** Shown before the first worker is created. */
function NoWorkersYet({ canCreateWorker, onNewWorker }: { canCreateWorker: boolean; onNewWorker: () => void }) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <EmptyState
      icon={Users}
      title={t("payroll.noWorkersYet")}
      description={t("payroll.workersAreSeparateFrom")}
      className="py-16"
      action={
        canCreateWorker ? (
          <Button className="mt-2" onClick={onNewWorker}>
            <Plus className="me-2 h-4 w-4" /> {t("payroll.addWorker")}
          </Button>
        ) : undefined
      }
    />
  );
}

export function WorkersTab({
  workerStaff,
  workerGroups,
  ungroupedWorkers,
  payments,
  rowActions,
  groupActions,
  onNewWorker,
  canChangeExistingRecords,
  canCreate,
}: WorkersTabProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const { workerPayments, selectedPayments, totalAmount } = payments;
  const canCreateWorker = canCreate("POST", API.employees.list.path);
  const canCreateWorkerGroup = canCreate("POST", "/api/worker-groups");
  const { formatAmount } = useCurrencyContext();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // The Workers tab must never render Employee records. The API also enforces
  // this boundary, but this client-side guard protects the UI from stale cache
  // data or historical memberships that predate the server validation.
  const workersOnly = useMemo(() => workerStaff.filter((worker) => worker.employeeType === "Worker"), [workerStaff]);
  const workerGroupsOnly = useMemo(
    () =>
      workerGroups.map((group) => ({
        ...group,
        members: (group.members || []).filter((member) => member.employeeType === "Worker"),
      })),
    [workerGroups]
  );

  const normalizedSearch = search.trim().toLowerCase();
  const matchesFilters = (worker: Employee) => {
    const matchesSearch =
      !normalizedSearch ||
      `${worker.firstName} ${worker.lastName}`.toLowerCase().includes(normalizedSearch) ||
      (worker.code || "").toLowerCase().includes(normalizedSearch) ||
      (worker.department || "").toLowerCase().includes(normalizedSearch);
    const matchesStatus =
      statusFilter === "all" || (statusFilter === "active" ? worker.active !== false : worker.active === false);
    return matchesSearch && matchesStatus;
  };

  const filteredWorkers = workersOnly.filter(matchesFilters);
  const filteredGroups = workerGroupsOnly
    .map((group) => ({ ...group, members: group.members.filter(matchesFilters) }))
    .filter((group) => group.members.length > 0);
  const filteredUngroupedWorkers = ungroupedWorkers.filter(
    (worker) => worker.employeeType === "Worker" && matchesFilters(worker)
  );

  const allSelected = workersOnly.length > 0 && workersOnly.every((worker) => workerPayments[worker.id]?.selected);
  const activeWorkers = workersOnly.filter((worker) => worker.active !== false).length;

  const handleSelectAll = () =>
    payments.setWorkersSelected(
      workersOnly.map((worker) => worker.id),
      !allSelected
    );
  const openGroupManager = groupActions.openWorkerGroupManager;

  return (
    <div className="space-y-5 pt-3">
      <WorkersTabStats
        workersOnly={workersOnly}
        activeWorkers={activeWorkers}
        workerGroupsOnly={workerGroupsOnly}
        selectedPayments={selectedPayments}
        totalAmount={totalAmount}
        formatAmount={formatAmount}
      />

      <WorkersTabToolbar
        search={search}
        setSearch={setSearch}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        handleSelectAll={handleSelectAll}
        workersOnly={workersOnly}
        allSelected={allSelected}
        canCreateWorkerGroup={canCreateWorkerGroup}
        onCreateWorkerGroup={groupActions.openCreateWorkerGroup}
        workerGroupsOnly={workerGroupsOnly}
        openGroupManager={openGroupManager}
        canCreateWorker={canCreateWorker}
        onNewWorker={onNewWorker}
        canChangeExistingRecords={canChangeExistingRecords}
        onPaySelected={payments.openBulkPayment}
        selectedPayments={selectedPayments}
      />

      {selectedPayments.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">
              {tNode("payroll.workersReadyForPayment", { count: selectedPayments.length })}
            </p>
            <p className="text-xs text-muted-foreground">{t("payroll.reviewIndividualPayAmounts")}</p>
          </div>
          <Badge variant="secondary" className="w-fit text-sm font-semibold">
            {tNode("payroll.total2", { totalAmount: formatAmount(totalAmount) })}
          </Badge>
        </div>
      )}

      {workersOnly.length === 0 ? (
        <NoWorkersYet canCreateWorker={canCreateWorker} onNewWorker={onNewWorker} />
      ) : filteredWorkers.length === 0 ? (
        <Card className="border-dashed py-14 text-center">
          <Search className="mx-auto h-5 w-5 text-muted-foreground" />
          <h3 className="mt-3 font-semibold">{t("payroll.noMatchingWorkers")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("payroll.tryAnotherSearchOr")}</p>
        </Card>
      ) : (
        <div className="space-y-5">
          {filteredGroups.map((group) => (
            <WorkersTabGroupSection
              key={group.id}
              group={group}
              workerPayments={workerPayments}
              formatAmount={formatAmount}
              openGroupManager={openGroupManager}
              canChangeExistingRecords={canChangeExistingRecords}
              deleteWorkerGroup={groupActions.deleteWorkerGroup}
              workerGroupsOnly={workerGroupsOnly}
              actions={rowActions}
            />
          ))}

          {filteredUngroupedWorkers.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
              <div className="border-b bg-muted/20 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold tracking-tight">{t("payroll.ungroupedWorkers")}</h3>
                  <Badge variant="outline">
                    {tNode("payroll.workers2", { count: filteredUngroupedWorkers.length })}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{t("payroll.workersThatAreNot")}</p>
              </div>
              <WorkersTable
                workers={filteredUngroupedWorkers}
                workerPayments={workerPayments}
                workerGroups={workerGroupsOnly}
                actions={rowActions}
                formatAmount={formatAmount}
                canChangeExistingRecords={canChangeExistingRecords}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
