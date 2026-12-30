// Extracted from ./UserManagementDrawer.tsx
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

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
      if (!res.ok) throw new Error(settingsUsersText("settings-users.failedToFetchErp"));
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

function useUserUpdateAndDeleteMutations({
  user,
  form,
  onUserDeleted,
}: {
  user: SettingsUserRow;
  form: UserDrawerForm;
  onUserDeleted: () => void;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { setNewPassword, setShowPasswordReset, setConfirmDelete } = form;
  const updateMutation = useSaveAction({
    mutationFn: async (data: unknown) => {
      const res = await factoryApiRequest("PUT", `/api/factory/users/${user.id}`, data);
      return res.json();
    },
    success: { title: t("settings-users.saved"), description: t("settings-users.userUpdatedSuccessfully") },
    onSaved: () => {
      refreshSettingsUsers();
      setNewPassword("");
      setShowPasswordReset(false);
    },
    errorTitle: t("settings-users.updateFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async () => {
      const res = await factoryApiRequest("DELETE", `/api/factory/users/${user.id}`, {});
      return res.json();
    },
    success: {
      title: t("settings-users.removed"),
      description: t("settings-users.hasBeenRemoved", { username: String(user.username) }),
    },
    onSaved: () => {
      refreshSettingsUsers();
      setConfirmDelete(false);
      onUserDeleted();
    },
    errorTitle: t("settings-users.deleteFailed"),
  });

  return { updateMutation, deleteMutation };
}

function useSaveErpRestrictionsMutation(user: SettingsUserRow, isPrivileged: boolean, hiddenErpCostFields: string[]) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("PUT", `/api/erp-user-hidden-costs/${user.id}`, {
        hiddenCostFields: isPrivileged ? [] : hiddenErpCostFields,
      });
      return res.json();
    },
    invalidate: [["/api/erp-user-hidden-costs", user.id]],
    success: { title: t("settings-users.saved"), description: t("settings-users.erpCostFieldRestrictions") },
    errorTitle: t("settings-users.saveFailed"),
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
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { toast } = useToast();
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const isPrivileged = hasRolePermissionIgnoringCase(user?.role, "company.privileged");
  const isViewOnly = user?.role?.toLowerCase() === "view only";

  const form = useUserDrawerFormState();
  const { hiddenErpCostFields } = form;
  // Everything but the never-read panel flags and the tab-group setter is returned as is.
  const { setShowPasswordReset, setAdvancedOpen, setOpenTabGroups, ...formFields } = form;

  useLoadUserIntoForm(user, isPrivileged, form);
  const erpHiddenCostData = useErpHiddenCosts(user, form.setHiddenErpCostFields);
  const { updateMutation, deleteMutation } = useUserUpdateAndDeleteMutations({ user, form, onUserDeleted });
  const saveErpRestrictionsMutation = useSaveErpRestrictionsMutation(user, isPrivileged, hiddenErpCostFields);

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
              title: t("settings-users.erpCostRestrictionsWere"),
              description: t("settings-users.theyCouldNotBe"),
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
