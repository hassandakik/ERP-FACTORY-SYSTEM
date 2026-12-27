import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { useMutation, useQuery, type QueryKey } from "@tanstack/react-query";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { queryClient } from "@/lib/queryClient";
import { fetchEmployeeGroupMembers } from "@/lib/api/payrollReads";
import type { PayrollActionEnv, PayrollMutation } from "./payrollContracts";
import type { EmployeeGroup } from "./payrollTypes";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

const newGroupSchema = z.object({ name: requiredText(), description: z.string() });
type NewGroupFormData = z.infer<typeof newGroupSchema>;

type MembershipChange = { groupId: number; employeeId: number };

/** Create-group and manage-members dialogs for employee (not worker) groups. */
export interface EmployeeGroupsController {
  createGroupDialogOpen: boolean;
  setCreateGroupDialogOpen: (open: boolean) => void;
  createGroupForm: UseFormReturn<NewGroupFormData>;
  createGroupMutation: PayrollMutation<NewGroupFormData>;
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
  const createGroupForm = useFormDialogForm<NewGroupFormData>(newGroupSchema, { name: "", description: "" });
  const [groupMembersDialogOpen, setGroupMembersDialogOpen] = useState(false);
  const [selectedGroupForMembers, setSelectedGroupForMembers] = useState<EmployeeGroup | null>(null);
  const membersKey = ["/api/employee-groups", selectedGroupForMembers?.id, "members"];

  const createGroupMutation = usePayrollSaveAction({
    mutationFn: async ({ name, description }: NewGroupFormData) =>
      env.apiRequest("POST", "/api/employee-groups", {
        name,
        description,
        companyId: env.companyId,
      }),
    invalidate: [["/api/employee-groups", env.companyId]],
    success: t("payroll.groupCreated"),
    onSaved: () => setCreateGroupDialogOpen(false),
    errorTitle: t("payroll.saveFailed"),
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
      createGroupForm,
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
