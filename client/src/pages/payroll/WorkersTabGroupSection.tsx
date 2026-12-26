// Extracted from ./WorkersTab.tsx
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { WorkerPaymentMap } from "./payrollContracts";
import type { WorkerGroup } from "./payrollTypes";
import { WorkersTable } from "./WorkersTable";
import type { WorkerRowCallbacks } from "./WorkerRowActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

interface WorkersTabGroupSectionProps {
  group: WorkerGroup;
  workerPayments: WorkerPaymentMap;
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
  openGroupManager: (group: WorkerGroup) => void;
  canChangeExistingRecords: boolean;
  deleteWorkerGroup: (groupId: number) => void;
  workerGroupsOnly: WorkerGroup[];
  actions: WorkerRowCallbacks;
}

export function WorkersTabGroupSection({
  group,
  workerPayments,
  formatAmount,
  openGroupManager,
  canChangeExistingRecords,
  deleteWorkerGroup,
  workerGroupsOnly,
  actions,
}: WorkersTabGroupSectionProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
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
            <Badge variant="outline">{tNode("payroll.workersLabel", { count: group.members.length })}</Badge>
            {groupSelected > 0 && <Badge>{tNode("payroll.selectedLabel", { groupSelected })}</Badge>}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {tNode("payroll.workerOnlyGroup", {
              value:
                groupSelected > 0
                  ? t("payroll.selectedPay", { groupPayTotal: String(formatAmount(groupPayTotal)) })
                  : t("payroll.noWorkersSelected"),
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ManageButton openGroupManager={openGroupManager} group={group} />
          {canChangeExistingRecords && (
            <ConfirmDialog
              trigger={
                <Button
                  aria-label={t("payroll.delete")}
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  data-testid={`button-delete-group-${group.id}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              }
              title={t("payroll.deleteWorkerGroup")}
              description={t("payroll.deleteWorkersBecome", { name: String(group.name) })}
              confirmText={t("payroll.delete")}
              tone="destructive"
              onConfirm={() => deleteWorkerGroup(group.id)}
            />
          )}
        </div>
      </div>
      <WorkersTable
        workers={group.members}
        workerPayments={workerPayments}
        workerGroups={workerGroupsOnly}
        actions={actions}
        formatAmount={formatAmount}
        groupId={group.id}
        canChangeExistingRecords={canChangeExistingRecords}
      />
    </section>
  );
}

function ManageButton({
  openGroupManager,
  group,
}: {
  openGroupManager: WorkersTabGroupSectionProps["openGroupManager"];
  group: WorkersTabGroupSectionProps["group"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => openGroupManager(group)}
      data-testid={`button-manage-group-${group.id}`}
    >
      <Pencil className="me-2 h-3.5 w-3.5" />
      {t("payroll.manage")}
    </Button>
  );
}
