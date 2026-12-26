// Extracted from ./RolePermissionMatrix.tsx
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { matrixActions, matrixResources, readableResource, type RoleChange } from "./rolePermissionMatrixModel";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import type { useRolePermissionMatrixRoles } from "./useRolePermissionMatrixRoles";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";

type SaveResponse = { revision: number; applied: number; mode: string };

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : settingsUsersText("settings-users.permissionRequestFailed");
}

export const MAX_BATCH = 100;

export function useRolePermissionMatrixSave({
  group,
  search,
  companyId,
  catalog,
  reason,
  role,
  setShowReview,
  setNotice,
  queryClient,
  roles,
  changes,
}: Pick<
  ReturnType<typeof useRolePermissionMatrixDraft>,
  "group" | "search" | "companyId" | "catalog" | "reason" | "role" | "setShowReview" | "setNotice" | "queryClient"
> &
  Pick<ReturnType<typeof useRolePermissionMatrixRoles>, "roles" | "changes">) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const visibleResources = useMemo(
    () =>
      matrixResources.filter(
        (resource) =>
          (group === "all" || resource.startsWith(`${group}.`)) &&
          (`${resource} ${readableResource(resource)}`.toLowerCase().includes(search.toLowerCase()) ||
            matrixActions.some((action) => action.includes(search.toLowerCase())))
      ),
    [group, search]
  );
  const companyMatches = !!companyId && catalog.data?.companyId === companyId && roles.data?.companyId === companyId;
  const canSave =
    companyMatches &&
    changes.length > 0 &&
    changes.length <= MAX_BATCH &&
    reason.trim().length >= 10 &&
    reason.trim().length <= 500 &&
    roles.data?.mode === "shadow" &&
    !roles.data.enforced;

  const mutation = useMutation<
    SaveResponse,
    Error,
    { changes: RoleChange[]; expectedRevision: number; reason: string }
  >({
    mutationFn: async (body) => {
      const response = await apiRequest("PUT", "/api/permissions-v2/role-rules", { roleKey: role, ...body });
      return response.json() as Promise<SaveResponse>;
    },
    onSuccess: async (result) => {
      setShowReview(false);
      setNotice(
        t("settings-users.savedShadowRulesAt", { applied: String(result.applied), revision: String(result.revision) })
      );
      await queryClient.invalidateQueries({ queryKey: ["/api/permissions-v2/roles", companyId] });
    },
    onError: async (error) => {
      setShowReview(false);
      setNotice(t("settings-users.saveFailedRefreshThe", { errorText: String(errorText(error)) }));
      await queryClient.invalidateQueries({ queryKey: ["/api/permissions-v2/roles", companyId] });
    },
  });
  return { visibleResources, companyMatches, canSave, mutation };
}
