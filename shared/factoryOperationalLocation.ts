import { hasRolePermission } from "./accessControlV2RolePermissions";
/** Beirut's operational warehouse rule. This does not govern transfers,
 * stock reports, recovery, or the location master. Never use a global ID. */
export const BEIRUT_PORT_LOCATION = "Beirut Port Location";
export const BEIRUT_PORT_ONLY_MESSAGE =
  "Only Beirut Port Location may be used for production entry and loading. Ask an administrator if you need another location.";

type OperationalLocation = {
  id: number;
  name: string;
  active?: boolean | null;
  deletedAt?: unknown;
  companyId?: number | null;
};
type OperationalCompany = {
  id?: number;
  name?: string | null;
  role?: string | null;
  assignedLocationId?: number | null;
};

export function normalizeOperationalLocationName(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function isBeirutPortName(name: string | null | undefined) {
  return normalizeOperationalLocationName(name) === normalizeOperationalLocationName(BEIRUT_PORT_LOCATION);
}

export function resolveFactoryOperationalLocations<T extends OperationalLocation>(
  company: OperationalCompany | null | undefined,
  locations: readonly T[]
) {
  const owned = locations.filter((row) => row.companyId == null || company?.id == null || row.companyId === company.id);
  const active = owned.filter((row) => row.active !== false && !row.deletedAt);
  const named = owned.filter((row) => isBeirutPortName(row.name));
  const port = named.length === 1 && active.includes(named[0]) ? named[0] : undefined;
  const scoped = named.length > 0 || /^beirut\s+factory\b/.test(normalizeOperationalLocationName(company?.name));
  const privileged = hasRolePermission(company?.role, "company.privileged");
  const restricted = scoped && !privileged;
  // A pre-existing assignment to a different location must not be silently
  // expanded by the default rule. Resolve that conflict administratively.
  const allowedPort =
    port && (!company?.assignedLocationId || company.assignedLocationId === port.id) ? port : undefined;
  const options = restricted ? (allowedPort ? [allowedPort] : []) : active;
  const defaultLocationId = restricted
    ? (allowedPort?.id ?? null)
    : (port?.id ?? (options.length === 1 ? options[0].id : null));
  return {
    scoped,
    restricted,
    options,
    defaultLocationId,
    allowedLocationId: restricted ? (allowedPort?.id ?? null) : null,
  };
}

export function operationalLocationAllowed(
  policy: Pick<ReturnType<typeof resolveFactoryOperationalLocations>, "restricted" | "allowedLocationId">,
  locationId: unknown
) {
  if (!policy.restricted) return true;
  return policy.allowedLocationId !== null && Number(locationId) === policy.allowedLocationId;
}
