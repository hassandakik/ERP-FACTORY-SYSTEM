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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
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
    newGroupName,
    setNewGroupName,
    newGroupDescription,
    setNewGroupDescription,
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
      <Dialog open={createEmployeeDialogOpen} onOpenChange={setCreateEmployeeDialogOpen}>
        <DialogContent data-testid="dialog-create-employee">
          <DialogHeader>
            <DialogTitle>{t("payroll.createNewEmployee")}</DialogTitle>
            <DialogDescription>{t("payroll.addANewWarehouse")}</DialogDescription>
          </DialogHeader>

          <EmployeeCrudDialogsForm
            createEmployeeForm={createEmployeeForm}
            createEmployeeMutation={createEmployeeMutation}
            employeeGroups={employeeGroups}
            setCreateEmployeeDialogOpen={setCreateEmployeeDialogOpen}
          />
        </DialogContent>
      </Dialog>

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
      <Dialog open={createGroupDialogOpen} onOpenChange={setCreateGroupDialogOpen}>
        <DialogContent data-testid="dialog-create-group">
          <DialogHeader>
            <DialogTitle>{t("payroll.createEmployeeGroup")}</DialogTitle>
            <DialogDescription>{t("payroll.createANewGroup")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">{t("payroll.groupName")}</label>
              <Input
                placeholder={t("payroll.eGWarehouseTeam")}
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                data-testid="input-group-name"
              />
            </div>
            <div>
              <label className="text-sm font-medium">{t("payroll.descriptionOptional")}</label>
              <Textarea
                placeholder={t("payroll.briefDescriptionOfThe")}
                value={newGroupDescription}
                onChange={(e) => setNewGroupDescription(e.target.value)}
                data-testid="input-group-description"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCreateGroupDialogOpen(false);
                  setNewGroupName("");
                  setNewGroupDescription("");
                }}
                data-testid="button-cancel-group"
              >
                {t("payroll.cancel")}
              </Button>
              {canCreateGroup && (
                <Button
                  onClick={() => createGroupMutation.mutate()}
                  disabled={!newGroupName.trim() || createGroupMutation.isPending}
                  data-testid="button-submit-group"
                >
                  {createGroupMutation.isPending ? t("payroll.creating") : t("payroll.createGroup")}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
