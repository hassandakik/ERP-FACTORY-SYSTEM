import { useState } from "react";
import { useMutation, useQuery, type QueryKey } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { fetchEmployeeGroupMembers } from "@/lib/api/payrollReads";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { EmployeeGroup } from "./payrollTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

type MembershipChange = { groupId: number; employeeId: number };

/** Create-group and manage-members dialogs for employee (not worker) groups. */
export interface EmployeeGroupsController {
  createGroupDialogOpen: boolean;
  setCreateGroupDialogOpen: (open: boolean) => void;
  newGroupName: string;
  setNewGroupName: (name: string) => void;
  newGroupDescription: string;
  setNewGroupDescription: (description: string) => void;
  createGroupMutation: PayrollMutation;
  groupMembersDialogOpen: boolean;
  setGroupMembersDialogOpen: (open: boolean) => void;
  selectedGroupForMembers: EmployeeGroup | null;
  /** Membership rows: `id` is the membership, `employeeId` the person. */
  groupMembers: { employeeId: number }[];
  addWorkerToGroupMutation: PayrollMutation<MembershipChange>;
  removeWorkerFromGroupMutation: PayrollMutation<MembershipChange>;
}

type GroupMember = { employeeId: number };

/** The open group's membership rows, each naming the employee it holds. */
function useGroupMembers(group: EmployeeGroup | null, queryKey: QueryKey): GroupMember[] {
  const { data = [] } = useQuery<GroupMember[]>({
    queryKey,
    queryFn: async () => (group ? ((await fetchEmployeeGroupMembers<GroupMember>(group.id)) ?? []) : []),
    enabled: !!group,
  });
  return data;
}

export function useEmployeeGroups(env: PayrollActionEnv): {
  openCreateGroup: () => void;
  openGroupMembers: (group: EmployeeGroup) => void;
  controller: EmployeeGroupsController;
} {
  const { t } = useModuleTranslation(payrollCatalog);
  const [createGroupDialogOpen, setCreateGroupDialogOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDescription, setNewGroupDescription] = useState("");
  const [groupMembersDialogOpen, setGroupMembersDialogOpen] = useState(false);
  const [selectedGroupForMembers, setSelectedGroupForMembers] = useState<EmployeeGroup | null>(null);
  const membersKey = ["/api/employee-groups", selectedGroupForMembers?.id, "members"];

  const createGroupMutation = useMutation({
    mutationFn: async () =>
      env.apiRequest("POST", "/api/employee-groups", {
        name: newGroupName,
        description: newGroupDescription,
        companyId: env.companyId,
      }),
    onSuccess: () => {
      env.toast({ title: t("payroll.groupCreated") });
      void queryClient.invalidateQueries({ queryKey: ["/api/employee-groups", env.companyId] });
      setCreateGroupDialogOpen(false);
      setNewGroupName("");
      setNewGroupDescription("");
    },
    onError: env.showError(t("payroll.saveFailed")),
  });

  const groupMembers = useGroupMembers(selectedGroupForMembers, membersKey);

  const addWorkerToGroupMutation = useMutation({
    mutationFn: async ({ groupId, employeeId }: MembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("POST", `/api/employee-groups/${groupId}/members/${employeeId}`, undefined);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membersKey }),
    onError: env.showError(t("payroll.updateFailed")),
  });

  const removeWorkerFromGroupMutation = useMutation({
    mutationFn: async ({ groupId, employeeId }: MembershipChange) => {
      env.assertCanChangeRecords();
      return env.apiRequest("DELETE", `/api/employee-groups/${groupId}/members/${employeeId}`, undefined);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membersKey }),
    onError: env.showError(t("payroll.updateFailed")),
  });

  return {
    openCreateGroup: () => setCreateGroupDialogOpen(true),
    openGroupMembers: (group) => {
      setSelectedGroupForMembers(group);
      setGroupMembersDialogOpen(true);
    },
    controller: {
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
    },
  };
}
