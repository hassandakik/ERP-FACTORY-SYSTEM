// Extracted from ./RolePermissionMatrix.tsx
import { canStageRoleDecision, matrixActions, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import type { useRolePermissionMatrixPart1 } from "./useRolePermissionMatrixPart1";
import type { useRolePermissionMatrixPart3 } from "./useRolePermissionMatrixPart3";

export function useRolePermissionMatrixPart4({
  role,
  setDraft,
  visibleResources,
}: Pick<ReturnType<typeof useRolePermissionMatrixPart1>, "role" | "setDraft"> &
  Pick<ReturnType<typeof useRolePermissionMatrixPart3>, "visibleResources">) {
  const setCell = (resource: AccessControlResource, action: AccessControlAction, decision: AccessDecision) => {
    if (!canStageRoleDecision(role, resource, action, decision)) return;
    setDraft((prior) => new Map(prior).set(ruleKey(resource, action), decision));
  };
  const bulkSet = (decision: AccessDecision, action?: AccessControlAction) => {
    setDraft((prior) => {
      const next = new Map(prior);
      for (const resource of visibleResources) {
        for (const currentAction of matrixActions) {
          if (action && currentAction !== action) continue;
          if (canStageRoleDecision(role, resource, currentAction, decision)) {
            next.set(ruleKey(resource, currentAction), decision);
          }
        }
      }
      return next;
    });
  };
  return { setCell, bulkSet };
}
