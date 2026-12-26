// Extracted from ./WorkersTable.tsx
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoreHorizontal, MinusCircle, Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "@/pages/payroll/payrollTypes";
import type { WorkerPaymentMap } from "./payrollContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export type PayrollWorker = Employee & {
  advanceInfo?: { total: number; count: number };
  deductionInfo?: { total: number; count: number };
};

/** What a worker row can do; each callback belongs to one payroll feature hook. */
export interface WorkerRowCallbacks {
  toggleWorker: (workerId: number) => void;
  updateAmount: (workerId: number, amount: string) => void;
  openStatement: (worker: Employee) => void;
  openEditWorker: (worker: Employee) => void;
  openDeduction: (worker: Employee) => void;
  deleteWorker: (worker: Employee) => void;
  assignWorkerToGroup: (groupId: number, workerId: number) => void;
}

export interface WorkersTableProps {
  workers: PayrollWorker[];
  workerPayments: WorkerPaymentMap;
  workerGroups: WorkerGroup[];
  actions: WorkerRowCallbacks;
  formatAmount: (amt: number) => string;
  /** Set for a group's table; the ungrouped table offers "Assign group" instead. */
  groupId?: number;
  /** False for View Only and Create Only: row actions that change the worker are hidden. */
  canChangeExistingRecords: boolean;
}

type AssignGroupProps = { worker: PayrollWorker; workerGroups: WorkerGroup[]; actions: WorkerRowCallbacks };

/** Put an ungrouped worker into a group. */
function AssignGroupSelect({ worker, workerGroups, actions }: AssignGroupProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Select onValueChange={(groupValue) => actions.assignWorkerToGroup(parseInt(groupValue), worker.id)}>
      <SelectTrigger
        className="hidden h-8 w-32 text-xs xl:flex"
        aria-label={t("payroll.assignGroup")}
        data-testid={`select-move-group-${worker.id}`}
      >
        <SelectValue placeholder={t("payroll.assignGroup")} />
      </SelectTrigger>
      <SelectContent>
        {workerGroups.map((group) => (
          <SelectItem key={group.id} value={String(group.id)}>
            {group.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function WorkerRowActions({
  groupId,
  workerGroups,
  worker,
  actions,
}: {
  groupId: number | undefined;
  workerGroups: WorkerGroup[];
  worker: PayrollWorker;
  actions: WorkerRowCallbacks;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const canAssignGroup = !groupId && workerGroups.length > 0;
  return (
    <div className="flex items-center justify-end gap-1">
      {canAssignGroup && <AssignGroupSelect worker={worker} workerGroups={workerGroups} actions={actions} />}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={t("payroll.actions")}
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            data-testid={`button-actions-worker-${worker.id}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            onClick={() => actions.openEditWorker(worker)}
            data-testid={`button-edit-worker-${worker.id}`}
          >
            <Pencil className="me-2 h-4 w-4" /> {t("payroll.editWorkerLabel")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.openDeduction(worker)} data-testid={`button-deduction-${worker.id}`}>
            <MinusCircle className="me-2 h-4 w-4" /> {t("payroll.addDeductionLabel")}
          </DropdownMenuItem>
          {canAssignGroup && (
            <DropdownMenuItem className="xl:hidden" onSelect={(event) => event.preventDefault()}>
              <span className="text-xs text-muted-foreground">{t("payroll.useAssignGroupBeside")}</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        trigger={
          <Button
            aria-label={t("payroll.delete")}
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive hover:text-destructive"
            data-testid={`button-delete-worker-${worker.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        }
        title={t("payroll.deleteWorker")}
        description={t("payroll.sureWantDeleteAction", {
          filter: String([worker.firstName, worker.lastName].filter(Boolean).join(" ")),
        })}
        confirmText={t("payroll.delete")}
        tone="destructive"
        onConfirm={() => actions.deleteWorker(worker)}
      />
    </div>
  );
}
