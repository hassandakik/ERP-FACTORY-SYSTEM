import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { WorkerGroup } from "./payrollTypes";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText as t } from "@/i18n/catalog/payroll";

type WorkerMembershipChange = { groupId: number; workerId: number };

/** Create-group and manage-members dialogs for worker groups. */
export interface WorkerGroupsController {
  createWorkerGroupDialogOpen: boolean;
  setCreateWorkerGroupDialogOpen: (open: boolean) => void;
  workerGroupName: string;
  setWorkerGroupName: (name: string) => void;
  workerGroupDescription: string;
  setWorkerGroupDescription: (description: string) => void;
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

export function useWorkerGroups(env: PayrollActionEnv): {
  actions: WorkerGroupActions;
  controller: WorkerGroupsController;
} {
  const [createWorkerGroupDialogOpen, setCreateWorkerGroupDialogOpen] = useState(false);
  const [workerGroupName, setWorkerGroupName] = useState("");
  const [workerGroupDescription, setWorkerGroupDescription] = useState("");
  const [workerGroupMembersDialogOpen, setWorkerGroupMembersDialogOpen] = useState(false);
  const [selectedWorkerGroupForMembers, setSelectedWorkerGroupForMembers] = useState<WorkerGroup | null>(null);
  const invalidateGroups = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/worker-groups/with-members", env.companyId] });

  const createWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async () =>
      env.apiRequest("POST", "/api/worker-groups", {
        name: workerGroupName.trim(),
        description: workerGroupDescription.trim(),
      }),
    success: t("payroll.groupCreated"),
    onSaved: () => {
      void invalidateGroups();
      setWorkerGroupName("");
      setWorkerGroupDescription("");
      setCreateWorkerGroupDialogOpen(false);
    },
    errorTitle: t("payroll.saveFailed"),
  });

  const deleteWorkerGroupMutation = usePayrollSaveAction({
    mutationFn: async (groupId: number) => {
      env.assertCanChangeRecords();
      return env.apiRequest("DELETE", `/api/worker-groups/${groupId}`, undefined);
    },
    success: t("payroll.groupDeleted"),
    onSaved: () => void invalidateGroups(),
    errorTitle: t("payroll.deleteFailed"),
  });

  const addWorkerToWorkerGroupMutation = useMutation({
    mutationFn: async ({ groupId, workerId }: WorkerMembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("POST", `/api/worker-groups/${groupId}/members/${workerId}`);
    },
    onSuccess: invalidateGroups,
    onError: env.showError(t("payroll.updateFailed")),
  });

  const removeWorkerFromWorkerGroupMutation = useMutation({
    mutationFn: async ({ groupId, workerId }: WorkerMembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("DELETE", `/api/worker-groups/${groupId}/members/${workerId}`);
    },
    onSuccess: invalidateGroups,
    onError: env.showError(t("payroll.updateFailed")),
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
      workerGroupName,
      setWorkerGroupName,
      workerGroupDescription,
      setWorkerGroupDescription,
      createWorkerGroupMutation,
      workerGroupMembersDialogOpen,
      setWorkerGroupMembersDialogOpen,
      selectedWorkerGroupForMembers,
      addWorkerToWorkerGroupMutation,
      removeWorkerFromWorkerGroupMutation,
    },
  };
}
