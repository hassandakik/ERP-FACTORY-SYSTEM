// Extracted from ./RolePermissionMatrix.tsx
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { pendingRoleChanges, roleRulesFor, type RoleRule } from "./rolePermissionMatrixModel";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

type RoleResponse = {
  companyId: number;
  revision: number;
  mode: string;
  enforced: boolean;
  rules: RoleRule[];
  impactCounts: Record<string, number>;
};

const EMPTY_RULES: RoleRule[] = [];

export function useRolePermissionMatrixRoles({
  companyId,
  catalog,
  role,
  setDraft,
  setShowReview,
  setReason,
  draft,
}: Pick<
  ReturnType<typeof useRolePermissionMatrixDraft>,
  "companyId" | "catalog" | "role" | "setDraft" | "setShowReview" | "setReason" | "draft"
>) {
  const roles = useQuery<RoleResponse>({
    queryKey: ["/api/permissions-v2/roles", companyId],
    queryFn: async () => {
      const response = await fetch("/api/permissions-v2/roles", { credentials: "include", cache: "no-store" });
      if (!response.ok)
        throw new Error(
          settingsUsersText("settings-users.shadowPolicyStorageUnavailable", { status: String(response.status) })
        );
      return response.json() as Promise<RoleResponse>;
    },
    enabled: !!companyId && catalog.isSuccess,
    retry: false,
  });
  const saved = useMemo(() => roleRulesFor(roles.data?.rules ?? EMPTY_RULES, role), [roles.data?.rules, role]);
  // A different company, role, or server revision always resets unsaved state.
  useEffect(() => {
    setDraft(new Map(saved));
    setShowReview(false);
    setReason("");
  }, [companyId, role, saved, setDraft, setReason, setShowReview]);

  const changes = useMemo(() => pendingRoleChanges(saved, draft), [saved, draft]);
  return { roles, saved, changes };
}
