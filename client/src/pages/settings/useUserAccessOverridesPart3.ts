// Extracted from ./UserAccessOverrides.tsx
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ruleKey, type RoleRuleKey } from "./rolePermissionMatrixModel";
import type { AccessDecision } from "@shared/accessControlV2";
import type { useUserAccessOverridesPart1 } from "./useUserAccessOverridesPart1";
import type { useUserAccessOverridesPart2 } from "./useUserAccessOverridesPart2";
import { readJson } from "./useUserAccessOverridesPart1";
import { type UserRule } from "./useUserAccessOverridesPart2";

const EMPTY: UserRule[] = [];

function rowsToMap(rows: UserRule[]) {
  return new Map<RoleRuleKey, AccessDecision>(rows.map((row) => [ruleKey(row.resource, row.action), row.decision]));
}

/** Company-scoped, shadow-only per-user decisions. Role assignment stays in the existing hardened editor. */
export type EffectiveSource = "not_member" | "system_role" | "hard_restriction" | "legacy" | "v2_active";

type EffectiveMatrix = {
  companyId: number;
  enforced: boolean;
  decisions: Partial<Record<string, Partial<Record<string, { allowed: boolean; source: EffectiveSource }>>>>;
};

export function useUserAccessOverridesPart3({
  companyId,
  userId,
  previewResource,
  previewAction,
  setDraft,
  setReason,
  setConfirm,
  setUserId,
  setMessage,
  user,
}: Pick<
  ReturnType<typeof useUserAccessOverridesPart1>,
  | "companyId"
  | "userId"
  | "previewResource"
  | "previewAction"
  | "setDraft"
  | "setReason"
  | "setConfirm"
  | "setUserId"
  | "setMessage"
> &
  Pick<ReturnType<typeof useUserAccessOverridesPart2>, "user">) {
  const effective = useQuery<EffectiveMatrix>({
    queryKey: ["/api/permissions-v2/users", companyId, userId, "effective", user.data?.policy?.revision],
    queryFn: () => readJson<EffectiveMatrix>(`/api/permissions-v2/users/${encodeURIComponent(userId)}/effective`),
    enabled: !!userId && !!companyId && user.data?.companyId === companyId && user.isSuccess,
    retry: false,
  });
  const effectiveDecision =
    effective.data && effective.data.companyId === companyId
      ? effective.data.decisions[previewResource]?.[previewAction]
      : undefined;
  const saved = useMemo(() => rowsToMap(user.data?.rules ?? EMPTY), [user.data?.rules]);
  useEffect(() => {
    setDraft(new Map(saved));
    setReason("");
    setConfirm(false);
  }, [companyId, userId, saved, setDraft, setReason, setConfirm]);
  useEffect(() => {
    setUserId("");
    setMessage("");
  }, [companyId, setUserId, setMessage]);
  return { effective, effectiveDecision, saved };
}
