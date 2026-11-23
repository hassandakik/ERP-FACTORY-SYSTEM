// Extracted from ./UserAccessOverrides.tsx
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { matrixResources, readableResource, pendingRoleChanges, type RoleChange } from "./rolePermissionMatrixModel";
import type { useUserAccessOverridesPart1 } from "./useUserAccessOverridesPart1";
import type { useUserAccessOverridesPart2 } from "./useUserAccessOverridesPart2";
import type { useUserAccessOverridesPart3 } from "./useUserAccessOverridesPart3";

export const MAX_BATCH = 100;

export function useUserAccessOverridesPart4({
  members,
  userId,
  companyId,
  draft,
  module,
  filter,
  reason,
  setConfirm,
  setMessage,
  client,
  user,
  saved,
}: Pick<
  ReturnType<typeof useUserAccessOverridesPart1>,
  "members" | "userId" | "companyId" | "draft" | "module" | "filter" | "reason" | "setConfirm" | "setMessage" | "client"
> &
  Pick<ReturnType<typeof useUserAccessOverridesPart2>, "user"> &
  Pick<ReturnType<typeof useUserAccessOverridesPart3>, "saved">) {
  const currentMember = members.data?.users?.find((item) => item.userId === userId);
  const locked =
    !currentMember ||
    ["Admin", "Developer"].includes(currentMember.role) ||
    userId === "" ||
    members.data?.companyId !== companyId ||
    user.data?.companyId !== companyId ||
    user.data?.role !== currentMember.role ||
    user.data?.policy?.mode !== "shadow" ||
    user.data?.enforced === true;
  const changes = useMemo(() => pendingRoleChanges(saved, draft), [saved, draft]);
  const rows = matrixResources.filter(
    (resource) =>
      (module === "all" || resource.startsWith(`${module}.`)) &&
      `${resource} ${readableResource(resource)}`.toLowerCase().includes(filter.toLowerCase())
  );
  const canSave =
    !locked &&
    changes.length > 0 &&
    changes.length <= MAX_BATCH &&
    reason.trim().length >= 10 &&
    reason.trim().length <= 500;
  const batch = useMutation({
    mutationFn: async (payload: { expectedRevision: number; changes: RoleChange[]; reason: string }) => {
      const response = await apiRequest("PUT", "/api/permissions-v2/user-overrides", { userId, ...payload });
      return response.json() as Promise<{ revision: number; applied: number }>;
    },
    onSuccess: async (result) => {
      setConfirm(false);
      setMessage(
        `Saved ${result.applied} shadow overrides at revision ${result.revision}. No live permissions were changed.`
      );
      await client.invalidateQueries({ queryKey: ["/api/permissions-v2/users", companyId, userId, "overrides"] });
      await client.invalidateQueries({ queryKey: ["/api/permissions-v2/preview"] });
    },
    onError: async (error: Error) => {
      setConfirm(false);
      setMessage(`Save failed: ${error.message}. Refresh the policy and review conflicting changes.`);
      await client.invalidateQueries({ queryKey: ["/api/permissions-v2/users", companyId, userId, "overrides"] });
    },
  });
  return { currentMember, locked, changes, rows, canSave, batch };
}
