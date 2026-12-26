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
import type { WorkerGroup } from "./payrollTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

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
  onCreateWorkerGroup: () => void;
  workerGroupsOnly: WorkerGroup[];
  openGroupManager: (group: WorkerGroup) => void;
  canCreateWorker: boolean;
  onNewWorker: () => void;
  canChangeExistingRecords: boolean;
  onPaySelected: () => void;
  selectedPayments: Employee[];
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
  onCreateWorkerGroup,
  workerGroupsOnly,
  openGroupManager,
  canCreateWorker,
  onNewWorker,
  canChangeExistingRecords,
  onPaySelected,
  selectedPayments,
}: WorkersTabToolbarProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <Card className="border-border/70 bg-card/60 p-3 shadow-xs">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <SearchWorkersNameSection search={search} setSearch={setSearch} />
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
                {t(`payroll.${status}`)}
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
            <CheckCheck className="me-2 h-4 w-4" />
            {allSelected ? t("payroll.deselectAllLabel") : t("payroll.selectAllLabel")}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-testid="button-worker-groups">
                <Users className="me-2 h-4 w-4" />
                {t("payroll.groups")}
                <ChevronDown className="ms-1.5 h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {canCreateWorkerGroup && (
                <DropdownMenuItem onClick={onCreateWorkerGroup} data-testid="button-create-worker-group">
                  <Plus className="me-2 h-4 w-4" />
                  {t("payroll.createGroup")}
                </DropdownMenuItem>
              )}
              {canCreateWorkerGroup && workerGroupsOnly.length > 0 && <DropdownMenuSeparator />}
              {workerGroupsOnly.map((group) => (
                <DropdownMenuItem
                  key={group.id}
                  onClick={() => openGroupManager(group)}
                  data-testid={`button-open-worker-group-${group.id}`}
                >
                  <Users className="me-2 h-4 w-4" />
                  <span className="truncate">{group.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {canCreateWorker && (
            <Button variant="outline" onClick={onNewWorker} data-testid="button-create-worker">
              <UserRoundPlus className="me-2 h-4 w-4" />
              {t("payroll.newWorker")}
            </Button>
          )}
          {canChangeExistingRecords && (
            <Button onClick={onPaySelected} disabled={selectedPayments.length === 0} data-testid="button-bulk-payment">
              <Banknote className="me-2 h-4 w-4" />
              {tNode("payroll.paySelected", { count: selectedPayments.length })}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function SearchWorkersNameSection({
  search,
  setSearch,
}: {
  search: WorkersTabToolbarProps["search"];
  setSearch: WorkersTabToolbarProps["setSearch"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <SearchField
      value={search}
      onValueChange={setSearch}
      placeholder={t("payroll.searchWorkersName")}
      className="h-10"
      wrapperClassName="flex-1 sm:max-w-md"
      data-testid="input-search-workers"
    />
  );
}
