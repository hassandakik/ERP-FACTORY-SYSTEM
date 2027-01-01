import type { UseFormReturn } from "react-hook-form";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState } from "react";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { WorkerGroup } from "./payrollTypes";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText as t } from "@/i18n/catalog/payroll";

type WorkerMembershipChange = { groupId: number; workerId: number };

/** Create-group and manage-members dialogs for worker groups. */
export interface WorkerGroupsController {
  createWorkerGroupDialogOpen: boolean;
  setCreateWorkerGroupDialogOpen: (open: boolean) => void;
  workerGroupForm: UseFormReturn<WorkerGroupForm>;
  createWorkerGroupMutation: PayrollMutation;
  workerGroupMembersDialogOpen: boolean;
  setWorkerGroupMembersDialogOpen: (open: boolean) => void;
  selectedWorkerGroupForMembers: WorkerGroup | null;
  addWorkerToWorkerGroupMutation: PayrollMutation<WorkerMembershipChange>;
  removeWorkerFromWorkerGroupMutation: PayrollMutation<WorkerMembershipChange>;
}

export interface WorkerGroupActions {
  openCreateWorkerGroup: () => void;
  /** Opens the members dialog with the group's worker members only. */
  openWorkerGroupManager: (group: WorkerGroup) => void;
  assignWorkerToGroup: (groupId: number, workerId: number) => void;
  deleteWorkerGroup: (groupId: number) => void;
}

const workerGroupSchema = z.object({
  workerGroupName: z.string(),
  workerGroupDescription: z.string(),
});

export type WorkerGroupForm = z.input<typeof workerGroupSchema>;

export const EMPTY_WORKER_GROUP: z.input<typeof workerGroupSchema> = {
  workerGroupName: "",
  workerGroupDescription: "",
};

export function useWorkerGroups(env: PayrollActionEnv): {
  actions: WorkerGroupActions;
  controller: WorkerGroupsController;
} {
  const [createWorkerGroupDialogOpen, setCreateWorkerGroupDialogOpen] = useState(false);
  const workerGroupForm = useFormDialogForm(workerGroupSchema, EMPTY_WORKER_GROUP);
  const [workerGroupName] = useFormDialogValue(workerGroupForm, "workerGroupName");
  const [workerGroupDescription] = useFormDialogValue(workerGroupForm, "workerGroupDescription");
  const [workerGroupMembersDialogOpen, setWorkerGroupMembersDialogOpen] = useState(false);
  const [selectedWorkerGroupForMembers, setSelectedWorkerGroupForMembers] = useState<WorkerGroup | null>(null);
  const groupsKey = ["/api/worker-groups/with-members", env.companyId];

  const createWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async () =>
      env.apiRequest("POST", "/api/worker-groups", {
        name: workerGroupName.trim(),
        description: workerGroupDescription.trim(),
      }),
    invalidate: [groupsKey],
    success: t("payroll.groupCreated"),
    onSaved: () => {
      setCreateWorkerGroupDialogOpen(false);
    },
    errorTitle: t("payroll.saveFailed"),
  });

  const deleteWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async (groupId: number) => {
      env.assertCanChangeRecords();
      return env.apiRequest("DELETE", `/api/worker-groups/${groupId}`, undefined);
    },
    invalidate: [groupsKey],
    success: t("payroll.groupDeleted"),
    errorTitle: t("payroll.deleteFailed"),
  });

  const addWorkerToWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async ({ groupId, workerId }: WorkerMembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("POST", `/api/worker-groups/${groupId}/members/${workerId}`);
    },
    invalidate: [groupsKey],
    waitForRefresh: true,
    errorTitle: t("payroll.updateFailed"),
  });

  const removeWorkerFromWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async ({ groupId, workerId }: WorkerMembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("DELETE", `/api/worker-groups/${groupId}/members/${workerId}`);
    },
    invalidate: [groupsKey],
    waitForRefresh: true,
    errorTitle: t("payroll.updateFailed"),
  });

  return {
    actions: {
      openCreateWorkerGroup: () => setCreateWorkerGroupDialogOpen(true),
      openWorkerGroupManager: (group) => {
        const workerMembers = (group.members || []).filter((member) => member.employeeType === "Worker");
        setSelectedWorkerGroupForMembers({ ...group, members: workerMembers });
        setWorkerGroupMembersDialogOpen(true);
      },
      assignWorkerToGroup: (groupId, workerId) => addWorkerToWorkerGroupMutation.mutate({ groupId, workerId }),
      deleteWorkerGroup: (groupId) => deleteWorkerGroupMutation.mutate(groupId),
    },
    controller: {
      createWorkerGroupDialogOpen,
      setCreateWorkerGroupDialogOpen,
      workerGroupForm,
      createWorkerGroupMutation,
      workerGroupMembersDialogOpen,
      setWorkerGroupMembersDialogOpen,
      selectedWorkerGroupForMembers,
      addWorkerToWorkerGroupMutation,
      removeWorkerFromWorkerGroupMutation,
    },
  };
}
