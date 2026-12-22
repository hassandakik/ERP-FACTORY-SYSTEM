import { customBusinessGrantFor, verifiedCustomAction, type CustomBusinessGrant } from "@shared/customBusinessActions";
import { customDataReadAllowed, customDataWriteAllowed } from "@shared/customDataReadPolicy";
import { selectedMutationRulesAllowed } from "@shared/customPageActions";
import type { CustomUserType } from "@shared/customUserTypes";
import type { EffectiveRouteAccess } from "../../security/access/routeAccessManifest";
import { customMasterDataActionAllowed } from "./customMasterDataActionPolicy";

export function customRequestReadAllowed(
  entry: CustomUserType,
  access: EffectiveRouteAccess | undefined,
  profile: unknown
) {
  const ruleIds = access?.ruleIds ?? [];
  const unsafeProfile =
    entry.strictDataReads &&
    profile === "offline-pages" &&
    ruleIds.some((id) => id.replace(/#\d+$/, "") === "GET /api/stock-items");
  return !unsafeProfile && customDataReadAllowed(entry, ruleIds, access?.methodFallback ?? true);
}

export function customRequestWriteGrant(entry: CustomUserType, access: EffectiveRouteAccess | undefined) {
  if (!access || !selectedMutationRulesAllowed(entry.pageActionSignatures, access.ruleIds, access.methodFallback))
    return null;
  const action = verifiedCustomAction(access.ruleIds, access.methodFallback);
  return action && customBusinessGrantFor(entry.businessActions ?? [], action);
}

export function customActionAllowed(
  entry: CustomUserType,
  action: Pick<CustomBusinessGrant, "resource" | "action">,
  body: unknown
): boolean {
  return (
    customMasterDataActionAllowed(entry, action, body) && customDataWriteAllowed(entry, action.resource, action.action)
  );
}
