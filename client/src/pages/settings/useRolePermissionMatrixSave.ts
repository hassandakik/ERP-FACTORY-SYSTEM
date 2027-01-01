// Extracted from ./RolePermissionMatrix.tsx
import { useMemo } from "react";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { matrixActions, matrixResources, readableResource, type RoleChange } from "./rolePermissionMatrixModel";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import type { useRolePermissionMatrixRoles } from "./useRolePermissionMatrixRoles";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, settingsUsersText } from "@/i18n/catalog/settings-users";
import { refreshListsAndWait } from "@/lib/refreshGroups";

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
  roles,
  changes,
}: Pick<
  ReturnType<typeof useRolePermissionMatrixDraft>,
  "group" | "search" | "companyId" | "catalog" | "reason" | "role" | "setShowReview" | "setNotice"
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

  const mutation = useSaveAction({
    mutationFn: async (body: { changes: RoleChange[]; expectedRevision: number; reason: string }) => {
      try {
        const response = await apiRequest("PUT", "/api/permissions-v2/role-rules", { roleKey: role, ...body });
        const result = (await response.json()) as SaveResponse;
        setNotice(
          t("settings-users.savedShadowRulesAt", { applied: String(result.applied), revision: String(result.revision) })
        );
        return result;
      } catch (error) {
        setNotice(t("settings-users.saveFailedRefreshThe", { errorText: String(errorText(error)) }));
        throw error;
      } finally {
        setShowReview(false);
        // Also after a refusal: the next save must start from the newest revision.
        await refreshListsAndWait([["/api/permissions-v2/roles", companyId]]);
      }
    },
    // The notice above the matrix shows the failure.
    errorTitle: shownOnScreen,
  });
  return { visibleResources, companyMatches, canSave, mutation };
}
