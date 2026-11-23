// Extracted from ./RolePermissionMatrix.tsx
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { matrixActions, matrixResources, readableResource, type RoleChange } from "./rolePermissionMatrixModel";
import type { useRolePermissionMatrixPart1 } from "./useRolePermissionMatrixPart1";
import type { useRolePermissionMatrixPart2 } from "./useRolePermissionMatrixPart2";

type SaveResponse = { revision: number; applied: number; mode: string };

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Permission request failed.";
}

export const MAX_BATCH = 100;

export function useRolePermissionMatrixPart3({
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
  ReturnType<typeof useRolePermissionMatrixPart1>,
  "group" | "search" | "companyId" | "catalog" | "reason" | "role" | "setShowReview" | "setNotice" | "queryClient"
> &
  Pick<ReturnType<typeof useRolePermissionMatrixPart2>, "roles" | "changes">) {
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
        `Saved ${result.applied} shadow rules at revision ${result.revision}. Live user access was not changed.`
      );
      await queryClient.invalidateQueries({ queryKey: ["/api/permissions-v2/roles", companyId] });
    },
    onError: async (error) => {
      setShowReview(false);
      setNotice(`Save failed: ${errorText(error)}. Refresh the page to recheck current revision before trying again.`);
      await queryClient.invalidateQueries({ queryKey: ["/api/permissions-v2/roles", companyId] });
    },
  });
  return { visibleResources, companyMatches, canSave, mutation };
}
