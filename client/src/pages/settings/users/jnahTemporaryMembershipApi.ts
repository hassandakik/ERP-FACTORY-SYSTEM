import { COMPANY_ROLE_PATHS } from "@/lib/api/companyRolePaths";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { settingsUsersText } from "@/i18n/catalog/settings-users";
import { z } from "zod";
import {
  type CorrectionCompanyId,
  JNAH_CORRECTION_COMPANIES,
  ownRoleSchema,
  parseOwnRoles,
  persistTemporaryMemberships,
  requireTemporaryMembershipStorage,
  isRecordedTemporaryRole,
  canRestoreOriginalMemberships,
} from "./jnahTemporaryMembershipStore";

const actorSchema = z.object({
  id: z.string(),
  username: z.string(),
  currentRole: z.string().nullish(),
  role: z.string().nullish(),
  currentCompanyId: z.number().nullish(),
});

function assertOnline() {
  if (isKnownOffline()) throw new Error(settingsUsersText("settings-users.jnahTemporaryOffline"));
}
async function verifyActor(actorId: string, activeCompanyId: number) {
  assertOnline();
  const actor = actorSchema.parse(await (await apiRequest("GET", API.auth.me.path)).json());
  if (
    actor.id !== actorId ||
    actor.username !== "dev" ||
    actor.currentCompanyId !== activeCompanyId ||
    !hasRolePermission(actor.currentRole ?? actor.role, "system.developer")
  )
    throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
}
export async function loadOwnCorrectionRoles(actorId: string) {
  assertOnline();
  return parseOwnRoles(await (await apiRequest("GET", COMPANY_ROLE_PATHS.ownJnahCorrection)).json(), actorId);
}
function assertCorrectionCompany(companyId: CorrectionCompanyId) {
  if (!JNAH_CORRECTION_COMPANIES.some((company) => company.id === companyId))
    throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
}
export type TemporaryMembershipAction = { companyId: CorrectionCompanyId; kind: "add" | "remove" };

async function createTemporaryMembership(actorId: string, companyId: CorrectionCompanyId) {
  const markers = requireTemporaryMembershipStorage(actorId);
  const roles = await loadOwnCorrectionRoles(actorId);
  if (roles.some((role) => role.companyId === companyId))
    throw new Error(settingsUsersText("settings-users.jnahTemporaryAlreadyAssigned"));
  if (!canRestoreOriginalMemberships(roles, markers))
    throw new Error(settingsUsersText("settings-users.jnahTemporaryRestoreBlocked"));
  assertOnline();
  const response = await apiRequest("POST", COMPANY_ROLE_PATHS.assignments, {
    userId: actorId,
    companyId,
    role: "Developer",
  });
  if (response.status !== 201) throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
  const created = ownRoleSchema.parse(await response.json());
  if (
    created.userId !== actorId ||
    created.companyId !== companyId ||
    !hasRolePermission(created.role, "system.developer")
  )
    throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
  try {
    persistTemporaryMemberships(actorId, { ...requireTemporaryMembershipStorage(actorId), [companyId]: created.id });
  } catch {
    throw new Error(settingsUsersText("settings-users.jnahTemporaryMarkerFailed", { id: String(created.id) }));
  }
}
async function removeTemporaryMembership(actorId: string, companyId: CorrectionCompanyId) {
  const markers = requireTemporaryMembershipStorage(actorId);
  const roles = await loadOwnCorrectionRoles(actorId);
  if (!canRestoreOriginalMemberships(roles, markers))
    throw new Error(settingsUsersText("settings-users.jnahTemporaryRestoreBlocked"));
  const role = roles.find((row) => row.companyId === companyId);
  if (!role || !isRecordedTemporaryRole(role, markers))
    throw new Error(settingsUsersText("settings-users.jnahTemporaryCannotRemove"));
  assertOnline();
  const response = await apiRequest("DELETE", COMPANY_ROLE_PATHS.assignment(role.id), {});
  if (response.status !== 204) throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
  const remaining = { ...requireTemporaryMembershipStorage(actorId) };
  delete remaining[companyId];
  persistTemporaryMemberships(actorId, remaining);
}
export async function changeTemporaryMembership(
  actorId: string,
  activeCompanyId: number,
  action: TemporaryMembershipAction
) {
  assertCorrectionCompany(action.companyId);
  await verifyActor(actorId, activeCompanyId);
  return action.kind === "add"
    ? createTemporaryMembership(actorId, action.companyId)
    : removeTemporaryMembership(actorId, action.companyId);
}
