// Extracted from ./WorkersTab.tsx
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Banknote, CheckCheck, ChevronDown, Plus, UserRoundPlus, Users } from "lucide-react";
import type { Employee } from "@shared/schema";
import type { usePayrollModel } from "./usePayrollModel";
import type { WorkerGroup } from "./payrollTypes";

type PayrollModel = ReturnType<typeof usePayrollModel>;
type WorkerStatusFilter = "all" | "active" | "inactive";

interface WorkersTabToolbarProps {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  statusFilter: WorkerStatusFilter;
  setStatusFilter: Dispatch<SetStateAction<WorkerStatusFilter>>;
  handleSelectAll: () => void;
  workersOnly: Employee[];
  allSelected: boolean;
  canCreateWorkerGroup: boolean;
  setCreateWorkerGroupDialogOpen: (val: boolean) => void;
  workerGroupsOnly: WorkerGroup[];
  openGroupManager: (group: WorkerGroup) => void;
  canCreateWorker: boolean;
  setNewWorkerDialogOpen: (val: boolean) => void;
  canChangeExistingRecords: boolean;
  setBulkPaymentDialogOpen: (val: boolean) => void;
  selectedPayments: PayrollModel["selectedPayments"];
}

export function WorkersTabToolbar({
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  handleSelectAll,
  workersOnly,
  allSelected,
  canCreateWorkerGroup,
  setCreateWorkerGroupDialogOpen,
  workerGroupsOnly,
  openGroupManager,
  canCreateWorker,
  setNewWorkerDialogOpen,
  canChangeExistingRecords,
  setBulkPaymentDialogOpen,
  selectedPayments,
}: WorkersTabToolbarProps) {
  return (
    <Card className="border-border/70 bg-card/60 p-3 shadow-xs">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <SearchField
            value={search}
            onValueChange={setSearch}
            placeholder="Search workers by name, code, or department..."
            className="h-10"
            wrapperClassName="flex-1 sm:max-w-md"
            data-testid="input-search-workers"
          />
          <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1">
            {(["all", "active", "inactive"] as const).map((status) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant={statusFilter === status ? "secondary" : "ghost"}
                className="h-8 capitalize"
                onClick={() => setStatusFilter(status)}
                data-testid={`button-worker-filter-${status}`}
              >
                {status}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={handleSelectAll}
            disabled={workersOnly.length === 0}
            data-testid="button-select-all-workers"
          >
            <CheckCheck className="mr-2 h-4 w-4" />
            {allSelected ? "Deselect All" : "Select All"}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-testid="button-worker-groups">
                <Users className="mr-2 h-4 w-4" />
                Groups
                <ChevronDown className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {canCreateWorkerGroup && (
                <DropdownMenuItem
                  onClick={() => setCreateWorkerGroupDialogOpen(true)}
                  data-testid="button-create-worker-group"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Create Group
                </DropdownMenuItem>
              )}
              {canCreateWorkerGroup && workerGroupsOnly.length > 0 && <DropdownMenuSeparator />}
              {workerGroupsOnly.map((group) => (
                <DropdownMenuItem
                  key={group.id}
                  onClick={() => openGroupManager(group)}
                  data-testid={`button-open-worker-group-${group.id}`}
                >
                  <Users className="mr-2 h-4 w-4" />
                  <span className="truncate">{group.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {canCreateWorker && (
            <Button variant="outline" onClick={() => setNewWorkerDialogOpen(true)} data-testid="button-create-worker">
              <UserRoundPlus className="mr-2 h-4 w-4" />
              New Worker
            </Button>
          )}
          {canChangeExistingRecords && (
            <Button
              onClick={() => setBulkPaymentDialogOpen(true)}
              disabled={selectedPayments.length === 0}
              data-testid="button-bulk-payment"
            >
              <Banknote className="mr-2 h-4 w-4" />
              Pay Selected ({selectedPayments.length})
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
