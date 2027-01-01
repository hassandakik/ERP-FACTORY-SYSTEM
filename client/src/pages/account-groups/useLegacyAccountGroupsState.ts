// Extracted from ./AccountGroups.tsx to keep that module under the source-size cap.
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { accountsApi } from "@/api/accountsApi";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import type { LedgerAccount } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { accountsText as text } from "@/i18n/catalog/accounts";
import { doneToast } from "@/lib/errorToast";
import { useSaveAction } from "@/hooks/use-save-action";

/** Every change here moves accounts between groups, so the screen waits for the new list. */
const reloadAccounts = { invalidate: [[API.ledgerAccounts.list.path]], waitForRefresh: true };

const createGroupSchema = z.object({
  newGroupName: z.string(),
  newGroupType: z.string(),
});

const renameGroupSchema = z.object({
  renameName: z.string(),
});

const addAccountsSchema = z.object({
  accountSearch: z.string(),
  selectedToAdd: z.custom<Set<number>>(),
});

type NewGroup = { name: string; accountType: string };

async function createGroup(companyId: number | undefined, { name, accountType }: NewGroup) {
  if (!companyId) throw new Error(text("accounts.noCompanySelected"));
  const res = await accountsApi.createLedgerAccount({ name, accountType, subType: "Group", companyId });
  return (await res.json()) as LedgerAccount;
}

export function useLegacyAccountGroupsState() {
  const isErp = useAppMode() === "erp";
  const { selectedCompany } = useCompany();

  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [addAccountsOpen, setAddAccountsOpen] = useState(false);
  const [dissolveConfirmId, setDissolveConfirmId] = useState<number | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [groupSearch, setGroupSearch] = useState("");
  const addForm = useFormDialogForm(addAccountsSchema, { accountSearch: "", selectedToAdd: new Set<number>() });
  const [accountSearch, setAccountSearch] = useFormDialogValue(addForm, "accountSearch");
  const [selectedToAdd, setSelectedToAdd] = useFormDialogValue(addForm, "selectedToAdd");

  const createForm = useFormDialogForm(createGroupSchema, { newGroupName: "", newGroupType: "" });
  const [newGroupName, setNewGroupName] = useFormDialogValue(createForm, "newGroupName");
  const [newGroupType, setNewGroupType] = useFormDialogValue(createForm, "newGroupType");
  const renameForm = useFormDialogForm(renameGroupSchema, { renameName: "" });
  const [renameName, setRenameName] = useFormDialogValue(renameForm, "renameName");

  const { data: allAccounts = [], isLoading } = useQuery<LedgerAccount[]>({
    queryKey: [API.ledgerAccounts.list.path, selectedCompany?.id],
    queryFn: async () => {
      const url = selectedCompany?.id
        ? `/api/ledger-accounts?companyId=${selectedCompany.id}`
        : API.ledgerAccounts.list.path;
      const res = await apiRequest("GET", url);
      return res.json();
    },
    enabled: !!selectedCompany,
  });

  // Groups = accounts marked with subType "Group" OR accounts that happen to have children
  // (backward-compat: groups created before subType tagging still show up)
  const childAccountIds = useMemo(() => {
    const set = new Set<number>();
    allAccounts.forEach((a) => {
      if (a.parentId) set.add(a.parentId);
    });
    return set;
  }, [allAccounts]);

  const parentGroups = useMemo(
    () => allAccounts.filter((a) => a.subType === "Group" || childAccountIds.has(a.id)),
    [allAccounts, childAccountIds]
  );

  const filteredGroups = useMemo(
    () =>
      parentGroups.filter(
        (g) =>
          g.name.toLowerCase().includes(groupSearch.toLowerCase()) ||
          g.code.toLowerCase().includes(groupSearch.toLowerCase())
      ),
    [parentGroups, groupSearch]
  );

  const selectedGroup = useMemo(
    () => allAccounts.find((a) => a.id === selectedGroupId) ?? null,
    [allAccounts, selectedGroupId]
  );

  const childrenOfSelected = useMemo(
    () => allAccounts.filter((a) => a.parentId === selectedGroupId),
    [allAccounts, selectedGroupId]
  );

  // Eligible accounts to add: exclude the group itself, already-children, other groups
  const groupIds = useMemo(() => new Set(parentGroups.map((g) => g.id)), [parentGroups]);

  const eligibleToAdd = useMemo(() => {
    if (!selectedGroupId) return [];
    const childIds = new Set(childrenOfSelected.map((c) => c.id));
    return allAccounts.filter(
      (a) =>
        a.id !== selectedGroupId &&
        !childIds.has(a.id) &&
        !groupIds.has(a.id) &&
        a.name.toLowerCase().includes(accountSearch.toLowerCase())
    );
  }, [allAccounts, selectedGroupId, childrenOfSelected, accountSearch, groupIds]);

  // --- Mutations ---
  const createGroupMutation = useSaveAction({
    mutationFn: (group: NewGroup) => createGroup(selectedCompany?.id, group),
    ...reloadAccounts,
    success: (data) =>
      doneToast(text("accounts.groupCreated"), text("accounts.isReadyAddAccounts", { name: data.name })),
    onSaved: (data) => {
      setCreateOpen(false);
      setNewGroupName("");
      setNewGroupType("");
      setSelectedGroupId(data.id);
    },
    errorTitle: text("accounts.failedToCreateGroup"),
  });

  const renameMutation = useSaveAction({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!selectedGroup) throw new Error(text("accounts.noGroupSelected"));
      return accountsApi.updateLedgerAccount(id, {
        id,
        name,
        accountType: selectedGroup.accountType,
        subType: "Group",
        companyId: selectedCompany?.id,
      });
    },
    ...reloadAccounts,
    success: text("accounts.groupRenamed"),
    onSaved: () => setRenameOpen(false),
    errorTitle: text("accounts.failedToRename"),
  });

  const assignMutation = useSaveAction({
    mutationFn: async ({ accountIds, parentId }: { accountIds: number[]; parentId: number | null }) =>
      accountsApi.bulkAssignParent(accountIds, parentId),
    ...reloadAccounts,
    success: text("accounts.accountsAddedToGroup"),
    onSaved: () => {
      setAddAccountsOpen(false);
      setSelectedToAdd(new Set());
      setAccountSearch("");
    },
    errorTitle: text("accounts.failedToAssignAccounts"),
  });

  const removeMutation = useSaveAction({
    mutationFn: async (accountId: number) => accountsApi.bulkAssignParent([accountId], null),
    ...reloadAccounts,
    success: text("accounts.accountRemovedFromGroup"),
    errorTitle: text("accounts.failedToRemoveAccount"),
  });

  // Dissolve = unlink all children + remove Group subType so it disappears from the groups list
  const dissolveMutation = useSaveAction({
    mutationFn: async (groupId: number) => {
      const children = allAccounts.filter((a) => a.parentId === groupId);
      if (children.length > 0) {
        await accountsApi.bulkAssignParent(
          children.map((c) => c.id),
          null
        );
      }
      const group = allAccounts.find((a) => a.id === groupId);
      if (!group) return;
      await accountsApi.updateLedgerAccount(groupId, {
        id: groupId,
        name: group.name,
        accountType: group.accountType,
        subType: null,
        companyId: selectedCompany?.id,
      });
    },
    ...reloadAccounts,
    success: doneToast(text("accounts.groupDissolved"), text("accounts.allAccountsHaveBeen")),
    onSaved: () => {
      setDissolveConfirmId(null);
      setSelectedGroupId(null);
    },
    errorTitle: text("accounts.failedToDissolveGroup"),
  });

  const handleCreateGroup = async () => {
    if (!newGroupName.trim() || !newGroupType) return;
    return createGroupMutation.mutateAsync({ name: newGroupName.trim(), accountType: newGroupType });
  };

  const handleAssignAccounts = async () => {
    if (!selectedGroupId || selectedToAdd.size === 0) return;
    return assignMutation.mutateAsync({ accountIds: Array.from(selectedToAdd), parentId: selectedGroupId });
  };

  const toggleSelectToAdd = (id: number) => {
    setSelectedToAdd((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const childCount = (groupId: number) => allAccounts.filter((a) => a.parentId === groupId).length;
  return {
    addForm,
    createForm,
    renameForm,
    accountSearch,
    addAccountsOpen,
    assignMutation,
    childCount,
    childrenOfSelected,
    createGroupMutation,
    createOpen,
    dissolveConfirmId,
    dissolveMutation,
    eligibleToAdd,
    filteredGroups,
    groupSearch,
    handleAssignAccounts,
    handleCreateGroup,
    isErp,
    isLoading,
    removeMutation,
    renameMutation,
    renameName,
    renameOpen,
    selectedGroup,
    selectedGroupId,
    selectedToAdd,
    setAccountSearch,
    setAddAccountsOpen,
    setCreateOpen,
    setDissolveConfirmId,
    setGroupSearch,
    setRenameName,
    setRenameOpen,
    setSelectedGroupId,
    setSelectedToAdd,
    toggleSelectToAdd,
  };
}
