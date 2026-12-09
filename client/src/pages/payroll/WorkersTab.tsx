import { useMemo, useState } from "react";
import type { usePayrollModel } from "./usePayrollModel";

type PayrollModel = ReturnType<typeof usePayrollModel>;
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-state";
import { Badge } from "@/components/ui/badge";
import { Plus, Search, Users } from "lucide-react";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { Employee } from "@shared/schema";
import { WorkersTable } from "./WorkersTable";
import { WorkersTabStats } from "./WorkersTabStats";
import { WorkersTabToolbar } from "./WorkersTabToolbar";
import { WorkersTabGroupSection } from "./WorkersTabGroupSection";
import { API } from "@/lib/api/endpoints";

interface WorkersTabProps {
  setNewWorkerDialogOpen: (val: boolean) => void;
  workerPaymentSummary: PayrollModel["workerPaymentSummary"];
  setBulkPaymentDialogOpen: (val: boolean) => void;
  selectedPayments: PayrollModel["selectedPayments"];
  totalAmount: number;
  workerStaff: Employee[];
  workerGroups: PayrollModel["workerGroupsData"];
  workerGroupsExpanded: Record<number, boolean>;
  setWorkerGroupsExpanded: PayrollModel["setWorkerGroupsExpanded"];
  workerPayments: PayrollModel["workerPayments"];
  setWorkerOverrides: PayrollModel["setWorkerOverrides"];
  setCreateWorkerGroupDialogOpen: (val: boolean) => void;
  setSelectedWorkerGroupForMembers: PayrollModel["setSelectedWorkerGroupForMembers"];
  setWorkerGroupMembersDialogOpen: (val: boolean) => void;
  setWorkerGroupMemberSelections: PayrollModel["setWorkerGroupMemberSelections"];
  deleteWorkerGroupMutation: PayrollModel["deleteWorkerGroupMutation"];
  handleToggleWorker: (id: number) => void;
  handleUpdateAmount: (id: number, val: string) => void;
  handleDeleteWorker: (worker: Employee) => void;
  setStatementEmployee: (val: Employee | null) => void;
  ungroupedWorkers: Employee[];
  addWorkerToWorkerGroupMutation: PayrollModel["addWorkerToWorkerGroupMutation"];
  setWorkerDeductionTarget: (val: Employee | null) => void;
  setSelectedWorkerForEdit: (val: Employee | null) => void;
  setEditWorkerDialogOpen: (val: boolean) => void;
  /** False for View Only and Create Only: hide controls that change existing records. */
  canChangeExistingRecords: boolean;
  canCreate: (method: string, path: string) => boolean;
}

export function WorkersTab({
  setNewWorkerDialogOpen,
  setBulkPaymentDialogOpen,
  selectedPayments,
  totalAmount,
  workerStaff,
  workerGroups,
  workerPayments,
  setWorkerOverrides,
  setCreateWorkerGroupDialogOpen,
  setSelectedWorkerGroupForMembers,
  setWorkerGroupMembersDialogOpen,
  setWorkerGroupMemberSelections,
  deleteWorkerGroupMutation,
  handleToggleWorker,
  handleUpdateAmount,
  handleDeleteWorker,
  setStatementEmployee,
  ungroupedWorkers,
  addWorkerToWorkerGroupMutation,
  setWorkerDeductionTarget,
  setSelectedWorkerForEdit,
  setEditWorkerDialogOpen,
  canChangeExistingRecords,
  canCreate,
}: WorkersTabProps) {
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

  const handleSelectAll = () => {
    const shouldSelectAll = !allSelected;
    setWorkerOverrides((previous) => {
      const next = { ...previous };
      workersOnly.forEach((worker) => {
        next[worker.id] = { ...next[worker.id], selected: shouldSelectAll };
      });
      return next;
    });
  };

  const openGroupManager = (group: PayrollModel["workerGroupsData"][number]) => {
    const workerMembers = (group.members || []).filter((member) => member.employeeType === "Worker");
    setSelectedWorkerGroupForMembers({ ...group, members: workerMembers });
    setWorkerGroupMembersDialogOpen(true);
    const selections: Record<number, boolean> = {};
    workerMembers.forEach((member) => {
      selections[member.id] = true;
    });
    setWorkerGroupMemberSelections(selections);
  };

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
        setCreateWorkerGroupDialogOpen={setCreateWorkerGroupDialogOpen}
        workerGroupsOnly={workerGroupsOnly}
        openGroupManager={openGroupManager}
        canCreateWorker={canCreateWorker}
        setNewWorkerDialogOpen={setNewWorkerDialogOpen}
        canChangeExistingRecords={canChangeExistingRecords}
        setBulkPaymentDialogOpen={setBulkPaymentDialogOpen}
        selectedPayments={selectedPayments}
      />

      {selectedPayments.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">{selectedPayments.length} workers ready for payment</p>
            <p className="text-xs text-muted-foreground">Review individual pay amounts below before processing.</p>
          </div>
          <Badge variant="secondary" className="w-fit text-sm font-semibold">
            {formatAmount(totalAmount)} total
          </Badge>
        </div>
      )}

      {workersOnly.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No workers yet"
          description="Workers are separate from Employees. Add a Worker here to manage worker payroll and deductions."
          className="py-16"
          action={
            canCreateWorker ? (
              <Button className="mt-2" onClick={() => setNewWorkerDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" /> Add Worker
              </Button>
            ) : undefined
          }
        />
      ) : filteredWorkers.length === 0 ? (
        <Card className="border-dashed py-14 text-center">
          <Search className="mx-auto h-5 w-5 text-muted-foreground" />
          <h3 className="mt-3 font-semibold">No matching workers</h3>
          <p className="mt-1 text-sm text-muted-foreground">Try another search or status filter.</p>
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
              deleteWorkerGroupMutation={deleteWorkerGroupMutation}
              workerGroupsOnly={workerGroupsOnly}
              handleToggleWorker={handleToggleWorker}
              handleUpdateAmount={handleUpdateAmount}
              handleDeleteWorker={handleDeleteWorker}
              setStatementEmployee={setStatementEmployee}
              setWorkerOverrides={setWorkerOverrides}
              setWorkerDeductionTarget={setWorkerDeductionTarget}
              setSelectedWorkerForEdit={setSelectedWorkerForEdit}
              setEditWorkerDialogOpen={setEditWorkerDialogOpen}
            />
          ))}

          {filteredUngroupedWorkers.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
              <div className="border-b bg-muted/20 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold tracking-tight">Ungrouped Workers</h3>
                  <Badge variant="outline">{filteredUngroupedWorkers.length} workers</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Workers that are not assigned to a worker group.</p>
              </div>
              <WorkersTable
                workers={filteredUngroupedWorkers}
                workerPayments={workerPayments}
                workerGroups={workerGroupsOnly}
                handleToggleWorker={handleToggleWorker}
                handleUpdateAmount={handleUpdateAmount}
                handleDeleteWorker={handleDeleteWorker}
                setStatementEmployee={setStatementEmployee}
                setWorkerOverrides={setWorkerOverrides}
                formatAmount={formatAmount}
                addWorkerToWorkerGroupMutation={addWorkerToWorkerGroupMutation}
                canChangeExistingRecords={canChangeExistingRecords}
                setWorkerDeductionTarget={setWorkerDeductionTarget}
                setSelectedWorkerForEdit={setSelectedWorkerForEdit}
                setEditWorkerDialogOpen={setEditWorkerDialogOpen}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
