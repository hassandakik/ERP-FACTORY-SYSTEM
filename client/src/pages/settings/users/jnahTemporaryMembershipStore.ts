import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

export const JNAH_CORRECTION_COMPANIES = [
  { id: 13, name: "HASSAN TRADING" },
  { id: 17, name: "JNAH" },
] as const;
export type CorrectionCompanyId = (typeof JNAH_CORRECTION_COMPANIES)[number]["id"];
const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const ownRoleSchema = z.object({
  id: positiveId,
  userId: z.string().min(1),
  companyId: positiveId,
  role: z.string().min(1),
});
const ownMembershipSchema = ownRoleSchema.extend({ companyActive: z.boolean() }).strict();
export type OwnRole = z.infer<typeof ownMembershipSchema>;
const markersSchema = z.object({ "13": positiveId.optional(), "17": positiveId.optional() }).strict();
export type TemporaryMembershipMarkers = z.infer<typeof markersSchema>;

export function parseOwnRoles(value: unknown, actorId: string) {
  const roles = z.array(ownMembershipSchema).parse(value);
  const ids = new Set<number>();
  const byCompany = new Map<number, OwnRole>();
  for (const role of roles) {
    const previous = byCompany.get(role.companyId);
    if (role.userId !== actorId || ids.has(role.id) || (previous && !compatibleOriginalRole(previous, role)))
      throw new Error(settingsUsersText("settings-users.jnahTemporaryUnverified"));
    ids.add(role.id);
    byCompany.set(role.companyId, role);
  }
  return roles;
}

/** Historical duplicates outside the correction pair are read evidence only.
 * Never collapse their identities, and never treat duplicate target rows as a
 * uniquely removable role. Contradictory original rows still fail closed. */
function compatibleOriginalRole(previous: OwnRole, role: OwnRole) {
  return (
    !JNAH_CORRECTION_COMPANIES.some((company) => company.id === role.companyId) &&
    previous.role === role.role &&
    previous.companyActive === role.companyActive
  );
}

function markerKey(actorId: string) {
  return `hmd:jnah-receipt-temporary-memberships:${actorId}`;
}

/** Local browser evidence of rows created by this exact panel; never adopt an existing assignment. */
export function readTemporaryMemberships(actorId: string): TemporaryMembershipMarkers | null {
  try {
    return markersSchema.parse(JSON.parse(window.localStorage.getItem(markerKey(actorId)) ?? "{}"));
  } catch {
    return null;
  }
}
export function persistTemporaryMemberships(actorId: string, markers: TemporaryMembershipMarkers) {
  window.localStorage.setItem(markerKey(actorId), JSON.stringify(markersSchema.parse(markers)));
}
export function requireTemporaryMembershipStorage(actorId: string) {
  const markers = readTemporaryMemberships(actorId);
  if (!markers) throw new Error(settingsUsersText("settings-users.jnahTemporaryStorageUnavailable"));
  persistTemporaryMemberships(actorId, markers);
  return markers;
}
export function isRecordedTemporaryRole(role: OwnRole, markers: TemporaryMembershipMarkers | null) {
  return (
    hasRolePermission(role.role, "system.developer") &&
    JNAH_CORRECTION_COMPANIES.some((company) => company.id === role.companyId && markers?.[company.id] === role.id)
  );
}

/** Only proceed when every protected original row permits an independent Developer login. */
export function canRestoreOriginalMemberships(roles: OwnRole[], markers: TemporaryMembershipMarkers | null) {
  const original = roles.filter((role) => !isRecordedTemporaryRole(role, markers));
  return (
    original.length > 0 &&
    original.every((role) => hasRolePermission(role.role, "system.developer") && role.companyActive)
  );
}
