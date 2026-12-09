// Extracted from ./WorkersTab.tsx
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { Employee } from "@shared/schema";
import type { usePayrollModel } from "./usePayrollModel";
import type { WorkerGroup } from "./payrollTypes";
import { WorkersTable } from "./WorkersTable";

type PayrollModel = ReturnType<typeof usePayrollModel>;

interface WorkersTabGroupSectionProps {
  group: WorkerGroup;
  workerPayments: PayrollModel["workerPayments"];
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
  openGroupManager: (group: WorkerGroup) => void;
  canChangeExistingRecords: boolean;
  deleteWorkerGroupMutation: PayrollModel["deleteWorkerGroupMutation"];
  workerGroupsOnly: WorkerGroup[];
  handleToggleWorker: (id: number) => void;
  handleUpdateAmount: (id: number, val: string) => void;
  handleDeleteWorker: (worker: Employee) => void;
  setStatementEmployee: (val: Employee | null) => void;
  setWorkerOverrides: PayrollModel["setWorkerOverrides"];
  setWorkerDeductionTarget: (val: Employee | null) => void;
  setSelectedWorkerForEdit: (val: Employee | null) => void;
  setEditWorkerDialogOpen: (val: boolean) => void;
}

export function WorkersTabGroupSection({
  group,
  workerPayments,
  formatAmount,
  openGroupManager,
  canChangeExistingRecords,
  deleteWorkerGroupMutation,
  workerGroupsOnly,
  handleToggleWorker,
  handleUpdateAmount,
  handleDeleteWorker,
  setStatementEmployee,
  setWorkerOverrides,
  setWorkerDeductionTarget,
  setSelectedWorkerForEdit,
  setEditWorkerDialogOpen,
}: WorkersTabGroupSectionProps) {
  const groupSelected = group.members.filter((member) => workerPayments[member.id]?.selected).length;
  const groupPayTotal = group.members.reduce((sum, member) => {
    const payment = workerPayments[member.id];
    return sum + (payment?.selected ? parseFloat(payment.amount || "0") : 0);
  }, 0);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
      <div className="flex flex-col gap-3 border-b bg-muted/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold tracking-tight">{group.name}</h3>
            <Badge variant="outline">{group.members.length} workers</Badge>
            {groupSelected > 0 && <Badge>{groupSelected} selected</Badge>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Worker-only group ·{" "}
            {groupSelected > 0 ? `${formatAmount(groupPayTotal)} selected pay` : "No workers selected"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => openGroupManager(group)}
            data-testid={`button-manage-group-${group.id}`}
          >
            <Pencil className="mr-2 h-3.5 w-3.5" />
            Manage
          </Button>
          {canChangeExistingRecords && (
            <ConfirmationDialog
              trigger={
                <Button
                  aria-label="Delete"
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  data-testid={`button-delete-group-${group.id}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              }
              title="Delete Worker Group"
              description={`Delete "${group.name}"? Workers will become ungrouped.`}
              confirmText="Delete"
              variant="destructive"
              onConfirm={() => deleteWorkerGroupMutation.mutate(group.id)}
            />
          )}
        </div>
      </div>
      <WorkersTable
        workers={group.members}
        workerPayments={workerPayments}
        workerGroups={workerGroupsOnly}
        handleToggleWorker={handleToggleWorker}
        handleUpdateAmount={handleUpdateAmount}
        handleDeleteWorker={handleDeleteWorker}
        setStatementEmployee={setStatementEmployee}
        setWorkerOverrides={setWorkerOverrides}
        formatAmount={formatAmount}
        groupId={group.id}
        canChangeExistingRecords={canChangeExistingRecords}
        setWorkerDeductionTarget={setWorkerDeductionTarget}
        setSelectedWorkerForEdit={setSelectedWorkerForEdit}
        setEditWorkerDialogOpen={setEditWorkerDialogOpen}
      />
    </section>
  );
}
