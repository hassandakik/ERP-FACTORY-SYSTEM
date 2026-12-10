// Extracted from ./WorkersTable.tsx
import type { usePayrollModel } from "./usePayrollModel";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoreHorizontal, MinusCircle, Pencil, Trash2 } from "lucide-react";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "@/pages/payroll/payrollTypes";

type PayrollModel = ReturnType<typeof usePayrollModel>;

export type PayrollWorker = Employee & {
  advanceInfo?: { total: number; count: number };
  deductionInfo?: { total: number; count: number };
};

export interface WorkersTableProps {
  workers: PayrollWorker[];
  workerPayments: PayrollModel["workerPayments"];
  workerGroups: PayrollModel["workerGroupsData"];
  handleToggleWorker: (id: number) => void;
  handleUpdateAmount: (id: number, val: string) => void;
  handleDeleteWorker: (worker: Employee) => void;
  setStatementEmployee: (val: Employee | null) => void;
  setWorkerOverrides: PayrollModel["setWorkerOverrides"];
  formatAmount: (amt: number) => string;
  addWorkerToWorkerGroupMutation?: PayrollModel["addWorkerToWorkerGroupMutation"];
  groupId?: number;
  setWorkerDeductionTarget?: (val: Employee | null) => void;
  setSelectedWorkerForEdit?: (val: Employee | null) => void;
  setEditWorkerDialogOpen?: (val: boolean) => void;
  /** False for View Only and Create Only: row actions that change the worker are hidden. */
  canChangeExistingRecords: boolean;
}

export function WorkerRowActions({
  groupId,
  workerGroups,
  addWorkerToWorkerGroupMutation,
  worker,
  setSelectedWorkerForEdit,
  setEditWorkerDialogOpen,
  setWorkerDeductionTarget,
  handleDeleteWorker,
}: {
  groupId: number | undefined;
  workerGroups: WorkerGroup[];
  addWorkerToWorkerGroupMutation: WorkersTableProps["addWorkerToWorkerGroupMutation"];
  worker: PayrollWorker;
  setSelectedWorkerForEdit: ((val: Employee | null) => void) | undefined;
  setEditWorkerDialogOpen: ((val: boolean) => void) | undefined;
  setWorkerDeductionTarget: ((val: Employee | null) => void) | undefined;
  handleDeleteWorker: (worker: Employee) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      {!groupId && workerGroups.length > 0 && addWorkerToWorkerGroupMutation && (
        <Select
          onValueChange={(groupValue) =>
            addWorkerToWorkerGroupMutation.mutate({ groupId: parseInt(groupValue), workerId: worker.id })
          }
        >
          <SelectTrigger className="hidden h-8 w-32 text-xs xl:flex" data-testid={`select-move-group-${worker.id}`}>
            <SelectValue placeholder="Assign group" />
          </SelectTrigger>
          <SelectContent>
            {workerGroups.map((group) => (
              <SelectItem key={group.id} value={String(group.id)}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label="Actions"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            data-testid={`button-actions-worker-${worker.id}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {setSelectedWorkerForEdit && setEditWorkerDialogOpen && (
            <DropdownMenuItem
              onClick={() => {
                setSelectedWorkerForEdit(worker);
                setEditWorkerDialogOpen(true);
              }}
              data-testid={`button-edit-worker-${worker.id}`}
            >
              <Pencil className="me-2 h-4 w-4" /> Edit worker
            </DropdownMenuItem>
          )}
          {setWorkerDeductionTarget && (
            <DropdownMenuItem
              onClick={() => setWorkerDeductionTarget(worker)}
              data-testid={`button-deduction-${worker.id}`}
            >
              <MinusCircle className="me-2 h-4 w-4" /> Add deduction
            </DropdownMenuItem>
          )}
          {!groupId && workerGroups.length > 0 && addWorkerToWorkerGroupMutation && (
            <DropdownMenuItem className="xl:hidden" onSelect={(event) => event.preventDefault()}>
              <span className="text-xs text-muted-foreground">Use Assign group beside this row on desktop</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmationDialog
        trigger={
          <Button
            aria-label="Delete"
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive hover:text-destructive"
            data-testid={`button-delete-worker-${worker.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        }
        title="Delete Worker"
        description={`Are you sure you want to delete ${[worker.firstName, worker.lastName].filter(Boolean).join(" ")}? This action cannot be undone.`}
        confirmText="Delete"
        variant="destructive"
        onConfirm={() => handleDeleteWorker(worker)}
      />
    </div>
  );
}
