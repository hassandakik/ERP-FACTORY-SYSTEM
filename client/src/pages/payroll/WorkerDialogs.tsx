import type { WorkerGroup } from "./payrollTypes";
import type { PayrollMutation } from "./payrollContracts";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Employee } from "@shared/schema";
import { DataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { CreateWorkerGroupDialog } from "./CreateWorkerGroupDialog";
import { EditWorkerDialog } from "./EditWorkerDialog";
import type { WorkerDialogsProps } from "./WorkerDialogsTypes";
import { WorkerDialogsContent } from "./WorkerDialogsContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
export type { WorkerDialogsProps } from "./WorkerDialogsTypes";

/** Every worker with a box that puts them in or out of the group. */
function WorkerGroupMembers({
  memberIds,
  recordChanges,
  selectedWorkerGroupForMembers,
  addWorkerToWorkerGroupMutation,
  removeWorkerFromWorkerGroupMutation,
  allWorkers,
}: {
  memberIds: Set<number>;
  recordChanges: ExistingRecordChangeAccess;
  selectedWorkerGroupForMembers: WorkerGroup | null;
  addWorkerToWorkerGroupMutation: PayrollMutation<{ groupId: number; workerId: number }>;
  removeWorkerFromWorkerGroupMutation: PayrollMutation<{ groupId: number; workerId: number }>;
  allWorkers: Employee[];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "member",
          header: t("payroll.inGroup"),
          width: "3rem",
          cell: (worker) => (
            <Checkbox
              checked={memberIds.has(worker.id)}
              disabled={!recordChanges.allowed}
              title={recordChanges.reason ?? undefined}
              onCheckedChange={(checked) => {
                if (!selectedWorkerGroupForMembers || !recordChanges.allowed) return;
                const toggle = checked ? addWorkerToWorkerGroupMutation : removeWorkerFromWorkerGroupMutation;
                toggle.mutate({ groupId: selectedWorkerGroupForMembers.id, workerId: worker.id });
              }}
              aria-label={[worker.firstName, worker.lastName].filter(Boolean).join(" ")}
              data-testid={`checkbox-group-member-${worker.id}`}
            />
          ),
        },
        {
          id: "name",
          header: t("payroll.name"),
          phone: "title",
          cell: (worker) => [worker.firstName, worker.lastName].filter(Boolean).join(" "),
        },
        {
          id: "department",
          header: t("payroll.department"),
          className: "text-muted-foreground",
          cell: (worker) => worker.department || "—",
        },
      ]}
      rows={allWorkers}
      rowKey={(worker) => worker.id}
      emptyMessage={t("payroll.noWorkersFound")}
    />
  );
}

export function WorkerDialogs({ records, groups, allWorkerGroups, allWorkers }: WorkerDialogsProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const {
    newWorkerDialogOpen,
    setNewWorkerDialogOpen,
    newWorkerForm,
    createWorkerMutation,
    editWorkerDialogOpen,
    setEditWorkerDialogOpen,
    selectedWorkerForEdit,
    editWorkerForm,
    updateWorkerMutation,
    deleteWorkerConflict,
    setDeleteWorkerConflict,
    handleForceDeleteWorker,
  } = records;
  const {
    workerGroupMembersDialogOpen,
    setWorkerGroupMembersDialogOpen,
    selectedWorkerGroupForMembers,
    addWorkerToWorkerGroupMutation,
    removeWorkerFromWorkerGroupMutation,
  } = groups;
  const { formatAmount } = useCurrencyContext();
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateWorkerGroup = recordChanges.canCreate("POST", "/api/worker-groups");
  const memberIds = new Set(
    allWorkerGroups
      .find((group) => group.id === selectedWorkerGroupForMembers?.id)
      ?.members?.map((member: { id: number }) => member.id)
  );

  return (
    <>
      {/* New Worker Dialog */}
      <WorkerDialogsContent
        createWorkerMutation={createWorkerMutation}
        newWorkerDialogOpen={newWorkerDialogOpen}
        newWorkerForm={newWorkerForm}
        setNewWorkerDialogOpen={setNewWorkerDialogOpen}
      />

      {/* Edit Worker Dialog */}
      <EditWorkerDialog
        recordChanges={recordChanges}
        editWorkerDialogOpen={editWorkerDialogOpen}
        setEditWorkerDialogOpen={setEditWorkerDialogOpen}
        selectedWorkerForEdit={selectedWorkerForEdit}
        editWorkerForm={editWorkerForm}
        updateWorkerMutation={updateWorkerMutation}
      />

      <CreateWorkerGroupDialog groups={groups} canCreateWorkerGroup={canCreateWorkerGroup} />

      {/* Manage Group Members Dialog */}
      <Dialog open={workerGroupMembersDialogOpen} onOpenChange={setWorkerGroupMembersDialogOpen}>
        <DialogContent className="max-w-lg" data-testid="dialog-worker-group-members">
          <DialogHeader>
            <DialogTitle>{tNode("payroll.manageGroup", { name: selectedWorkerGroupForMembers?.name })}</DialogTitle>
            <DialogDescription>{t("payroll.toggleWorkersInOr")}</DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-auto border rounded-md">
            <WorkerGroupMembers
              memberIds={memberIds}
              recordChanges={recordChanges}
              selectedWorkerGroupForMembers={selectedWorkerGroupForMembers}
              addWorkerToWorkerGroupMutation={addWorkerToWorkerGroupMutation}
              removeWorkerFromWorkerGroupMutation={removeWorkerFromWorkerGroupMutation}
              allWorkers={allWorkers}
            />
          </div>
          <div className="flex justify-end pt-2">
            <Button onClick={() => setWorkerGroupMembersDialogOpen(false)} data-testid="button-close-group-members">
              {t("payroll.done")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Worker Balance Conflict Alert */}
      <AlertDialog open={!!deleteWorkerConflict} onOpenChange={(open) => !open && setDeleteWorkerConflict(null)}>
        <AlertDialogContent data-testid="dialog-delete-worker-conflict">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("payroll.workerHasNonZero")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteWorkerConflict && (
                <>
                  {tNode("payroll.hasANonZero", {
                    firstName: (
                      <span className="font-semibold">
                        {deleteWorkerConflict.employee.firstName} {deleteWorkerConflict.employee.lastName}
                      </span>
                    ),
                  })}
                  <div className="mt-2 space-y-1 font-mono text-sm">
                    <div>
                      {tNode("payroll.employeeBalance", {
                        employeeBalance: formatAmount(deleteWorkerConflict.employeeBalance),
                      })}
                    </div>
                    <div>
                      {tNode("payroll.ledgerBalance", {
                        ledgerBalance: formatAmount(deleteWorkerConflict.ledgerBalance),
                      })}
                    </div>
                  </div>
                  <p className="mt-3">{t("payroll.deletingThisWorkerWill")}</p>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => setDeleteWorkerConflict(null)}
              data-testid="button-cancel-force-delete-worker"
            >
              {t("payroll.cancel")}
            </AlertDialogCancel>
            {recordChanges.allowed && (
              <AlertDialogAction
                onClick={handleForceDeleteWorker}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-testid="button-confirm-force-delete-worker"
              >
                {t("payroll.deleteAnyway")}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
