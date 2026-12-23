// Extracted from ./UserManagementDrawer.tsx
import { useEffect, useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { refreshSettingsUsers } from "./useSettingsUsers";
import type { SettingsUserRow } from "../settingsTypes";
import type { Company } from "@shared/schema";
import {
  applyUserToForm,
  isUserFormDirty,
  useLoadUserIntoForm,
  useUserDrawerFormState,
  userUpdatePayload,
  type UserDrawerForm,
} from "./userManagementDrawerForm";

export interface UserManagementDrawerProps {
  user: SettingsUserRow;
  open: boolean;
  onClose: () => void;
  companies: Company[];
  onUserDeleted: () => void;
}

function useErpHiddenCosts(user: SettingsUserRow, setHiddenErpCostFields: UserDrawerForm["setHiddenErpCostFields"]) {
  const { data: erpHiddenCostData } = useQuery<{ hiddenCostFields: string[] }>({
    queryKey: ["/api/erp-user-hidden-costs", user?.id],
    queryFn: async () => {
      const res = await fetch(`/api/erp-user-hidden-costs/${user?.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch ERP hidden cost fields");
      return res.json();
    },
    enabled: !!user?.id,
  });

  useEffect(() => {
    if (erpHiddenCostData?.hiddenCostFields) {
      setHiddenErpCostFields(erpHiddenCostData.hiddenCostFields);
    }
  }, [erpHiddenCostData, setHiddenErpCostFields]);
  return erpHiddenCostData;
}

type Toast = ReturnType<typeof useToast>["toast"];

function useUserUpdateAndDeleteMutations({
  user,
  form,
  onUserDeleted,
  toast,
}: {
  user: SettingsUserRow;
  form: UserDrawerForm;
  onUserDeleted: () => void;
  toast: Toast;
}) {
  const { setNewPassword, setShowPasswordReset, setConfirmDelete } = form;
  const updateMutation = useMutation({
    mutationFn: async (data: unknown) => {
      const res = await factoryApiRequest("PUT", `/api/factory/users/${user.id}`, data);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to update user");
      }
      return res.json();
    },
    onSuccess: () => {
      refreshSettingsUsers();
      toast({ title: "Saved", description: "User updated successfully" });
      setNewPassword("");
      setShowPasswordReset(false);
    },
    onError: (err: Error) => {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const res = await factoryApiRequest("DELETE", `/api/factory/users/${user.id}`, {});
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to remove user");
      }
      return res.json();
    },
    onSuccess: () => {
      refreshSettingsUsers();
      toast({ title: "Removed", description: `${user.username} has been removed` });
      setConfirmDelete(false);
      onUserDeleted();
    },
    onError: (err: Error) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  return { updateMutation, deleteMutation };
}

function useSaveErpRestrictionsMutation(
  user: SettingsUserRow,
  isPrivileged: boolean,
  hiddenErpCostFields: string[],
  toast: Toast
) {
  return useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PUT", `/api/erp-user-hidden-costs/${user.id}`, {
        hiddenCostFields: isPrivileged ? [] : hiddenErpCostFields,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to save ERP restrictions");
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/erp-user-hidden-costs", user.id] });
      toast({ title: "Saved", description: "ERP cost field restrictions updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });
}

function useUserFormDirty(
  user: SettingsUserRow,
  form: UserDrawerForm,
  erpHiddenCostData: { hiddenCostFields: string[] } | undefined,
  isPrivileged: boolean
) {
  const { username, displayName, newPassword, hasErpAccess, hasFactoryAccess, pageAccess } = form;
  const { hiddenCostFields, hiddenErpCostFields } = form;
  return useMemo(
    () =>
      isUserFormDirty(
        user,
        {
          username,
          displayName,
          newPassword,
          hasErpAccess,
          hasFactoryAccess,
          pageAccess,
          hiddenCostFields,
          hiddenErpCostFields,
        },
        erpHiddenCostData?.hiddenCostFields ?? [],
        isPrivileged
      ),
    [
      user,
      username,
      displayName,
      newPassword,
      hasErpAccess,
      hasFactoryAccess,
      pageAccess,
      hiddenCostFields,
      hiddenErpCostFields,
      erpHiddenCostData,
      isPrivileged,
    ]
  );
}

export function useUserManagementDrawerState({
  user,
  onUserDeleted,
}: Pick<UserManagementDrawerProps, "user" | "onUserDeleted">) {
  const { toast } = useToast();
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const isPrivileged = ["admin", "owner", "developer"].includes(user?.role?.toLowerCase() ?? "");
  const isViewOnly = user?.role?.toLowerCase() === "view only";

  const form = useUserDrawerFormState();
  const { hiddenErpCostFields } = form;
  // Everything but the never-read panel flags and the tab-group setter is returned as is.
  const { setShowPasswordReset, setAdvancedOpen, setOpenTabGroups, ...formFields } = form;

  useLoadUserIntoForm(user, isPrivileged, form);
  const erpHiddenCostData = useErpHiddenCosts(user, form.setHiddenErpCostFields);
  const { updateMutation, deleteMutation } = useUserUpdateAndDeleteMutations({ user, form, onUserDeleted, toast });
  const saveErpRestrictionsMutation = useSaveErpRestrictionsMutation(user, isPrivileged, hiddenErpCostFields, toast);

  const toggleTabGroup = (group: string) => {
    setOpenTabGroups((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  const isDirty = useUserFormDirty(user, form, erpHiddenCostData, isPrivileged);

  const handleSaveAll = () => {
    const payload = userUpdatePayload(user, form, isPrivileged);
    requestPasswordConfirmation(
      () =>
        updateMutation.mutate(payload, {
          onSuccess: () => {
            if (isPrivileged) return;
            if (erpHiddenCostData) return saveErpRestrictionsMutation.mutate();
            // Without the saved list, saving would lift restrictions nobody chose to lift.
            toast({
              title: "ERP cost restrictions were not changed",
              description: "They could not be loaded. Close and reopen this user to change them.",
              variant: "destructive",
            });
          },
        }),
      "Update User"
    );
  };

  const handleDiscard = () => {
    if (!user) return;
    applyUserToForm(user, isPrivileged, form);
    form.setHiddenErpCostFields(erpHiddenCostData?.hiddenCostFields ?? []);
    form.setNewPassword("");
    setShowPasswordReset(false);
  };
  return {
    requestPasswordConfirmation,
    PasswordConfirmationDialog,
    isPrivileged,
    isViewOnly,
    ...formFields,
    updateMutation,
    deleteMutation,
    saveErpRestrictionsMutation,
    toggleTabGroup,
    isDirty,
    handleSaveAll,
    handleDiscard,
  };
}
