import type { EmployeeDeleteConflict } from "./payrollTypes";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { CreateEmployeeGroupDialog } from "./CreateEmployeeGroupDialog";
import { EmployeeCrudDialogsForm, type EmployeeCrudDialogsProps } from "./EmployeeCrudDialogsForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** Says what blocks a normal delete before offering a forced one. */
function DeleteConflictHeader({
  deleteConflict,
  formatAmount,
}: {
  deleteConflict: EmployeeDeleteConflict | null;
  formatAmount: (amount: number | string | null | undefined) => string;
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t("payroll.employeeHasNonZero")}</AlertDialogTitle>
      <AlertDialogDescription>
        {deleteConflict && (
          <>
            {tNode("payroll.hasANonZero", {
              firstName: (
                <span className="font-semibold">
                  {deleteConflict.employee.firstName} {deleteConflict.employee.lastName}
                </span>
              ),
            })}
            <div className="mt-2 space-y-1 font-mono text-sm">
              <div>
                {tNode("payroll.employeeBalance", {
                  employeeBalance: formatAmount(deleteConflict.employeeBalance),
                })}
              </div>
              <div>{tNode("payroll.ledgerBalance", { ledgerBalance: formatAmount(deleteConflict.ledgerBalance) })}</div>
            </div>
            <p className="mt-3">{t("payroll.deletingThisEmployeeWill")}</p>
          </>
        )}
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}

export function EmployeeCrudDialogs({ records, groups, employeeGroups, employeeStaff }: EmployeeCrudDialogsProps) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  const {
    createEmployeeDialogOpen,
    setCreateEmployeeDialogOpen,
    createEmployeeForm,
    createEmployeeMutation,
    deleteConflict,
    setDeleteConflict,
    handleForceDeleteEmployee,
  } = records;
  const {
    createGroupDialogOpen,
    setCreateGroupDialogOpen,
    createGroupForm,
    createGroupMutation,
    groupMembersDialogOpen,
    setGroupMembersDialogOpen,
    selectedGroupForMembers,
    groupMembers,
    addWorkerToGroupMutation,
    removeWorkerFromGroupMutation,
  } = groups;
  const { formatAmount } = useCurrencyContext();
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateGroup = recordChanges.canCreate("POST", "/api/employee-groups");

  return (
    <>
      {/* Create Employee Dialog */}
      <EmployeeCrudDialogsForm
        createEmployeeDialogOpen={createEmployeeDialogOpen}
        createEmployeeForm={createEmployeeForm}
        createEmployeeMutation={createEmployeeMutation}
        employeeGroups={employeeGroups}
        setCreateEmployeeDialogOpen={setCreateEmployeeDialogOpen}
      />

      {/* Balance Conflict Warning */}
      <AlertDialog open={!!deleteConflict} onOpenChange={(open) => !open && setDeleteConflict(null)}>
        <AlertDialogContent data-testid="dialog-delete-conflict">
          <DeleteConflictHeader deleteConflict={deleteConflict} formatAmount={formatAmount} />
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteConflict(null)} data-testid="button-cancel-force-delete">
              {t("payroll.cancel")}
            </AlertDialogCancel>
            {recordChanges.allowed && (
              <AlertDialogAction
                onClick={handleForceDeleteEmployee}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-testid="button-confirm-force-delete"
              >
                {t("payroll.deleteAnyway")}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create Group Dialog */}
      <CreateEmployeeGroupDialog
        {...{ createGroupDialogOpen, setCreateGroupDialogOpen, createGroupForm, createGroupMutation, canCreateGroup }}
      />

      {/* Manage Group Members Dialog */}
      <Dialog open={groupMembersDialogOpen} onOpenChange={setGroupMembersDialogOpen}>
        <DialogContent className="max-w-md" data-testid="dialog-manage-group-members">
          <DialogHeader>
            <DialogTitle>{tNode("payroll.manageGroupMembers", { name: selectedGroupForMembers?.name })}</DialogTitle>
            <DialogDescription>{t("payroll.selectWorkersToAdd")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {(employeeStaff || []).map((worker) => {
              const isMember = groupMembers.some((m) => m.employeeId === worker.id);
              return (
                <div key={worker.id} className="flex items-center gap-2 p-2 rounded-sm border">
                  <Checkbox
                    id={`worker-${worker.id}`}
                    checked={isMember}
                    disabled={!recordChanges.allowed}
                    title={recordChanges.reason ?? undefined}
                    onCheckedChange={(checked) => {
                      if (!recordChanges.allowed || !selectedGroupForMembers) return;
                      const change = checked ? addWorkerToGroupMutation : removeWorkerFromGroupMutation;
                      change.mutate({ groupId: selectedGroupForMembers.id, employeeId: worker.id });
                    }}
                    data-testid={`checkbox-worker-${worker.id}`}
                  />
                  <label htmlFor={`worker-${worker.id}`} className="cursor-pointer flex-1">
                    {worker.firstName} {worker.lastName}
                  </label>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={() => setGroupMembersDialogOpen(false)}
              data-testid="button-close-members-dialog"
            >
              {t("payroll.done")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
