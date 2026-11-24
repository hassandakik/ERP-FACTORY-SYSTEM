// Extracted from ./RolePermissionMatrix.tsx
import { canStageRoleDecision, matrixActions, ruleKey } from "./rolePermissionMatrixModel";
import type { AccessControlAction, AccessControlResource, AccessDecision } from "@shared/accessControlV2";
import type { useRolePermissionMatrixDraft } from "./useRolePermissionMatrixDraft";
import type { useRolePermissionMatrixSave } from "./useRolePermissionMatrixSave";

export function useRolePermissionMatrixCellEditing({
  role,
  setDraft,
  visibleResources,
}: Pick<ReturnType<typeof useRolePermissionMatrixDraft>, "role" | "setDraft"> &
  Pick<ReturnType<typeof useRolePermissionMatrixSave>, "visibleResources">) {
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
