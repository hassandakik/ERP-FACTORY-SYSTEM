import { pageActionGrantError } from "./customPageActions";
import { customRouteGrantError } from "./customRoutePages";
import { validCustomFactoryPages } from "./customFactoryPages";
import { validCustomBusinessGrants, type CustomBusinessGrant } from "./customBusinessActions";
import { COMPANY_ROLE_NAMES } from "./accessControlV2RolePermissions";
import { userOverrideCatalog, userOverrideRefusal } from "./userAccessOverrides";

export const CUSTOM_BASE = "Normal User";
export const customPermissions = userOverrideCatalog(CUSTOM_BASE).filter(
  (item) => !userOverrideRefusal(CUSTOM_BASE, item.key, true)
);

export interface CustomUserType {
  id: string;
  name: string;
  grants: string[];
  factoryPages?: string[];
  customRoutePaths?: string[]; // Explicit pilot; absent preserves saved access.
  strictDataReads?: true; // Explicit pilot opt-in; absent preserves existing access.
  pageActionSignatures?: string[]; // Exact reviewed operation selections; absent is legacy.
  businessActions?: CustomBusinessGrant[]; // undefined preserves existing behavior; [] denies business mutations
  members: number[]; // Membership IDs, never reusable global user IDs
}

export interface TypeDirectory {
  revision: number;
  types: CustomUserType[];
}

export interface TypeEditorData extends TypeDirectory {
  companyId: number;
  people: { id: number; username: string; userId?: string }[];
  history?: { id: number; username: string; action: string; createdAt: string; changes: unknown }[];
}

export function customTypeGrantError(entry: CustomUserType): string | null {
  const keys = new Set(customPermissions.map((item) => item.key));
  if (entry.grants.some((key) => !keys.has(key)) || new Set(entry.grants).size !== entry.grants.length) {
    return "Choose valid permissions.";
  }
  if (entry.factoryPages !== undefined && !validCustomFactoryPages(entry.factoryPages))
    return "Choose valid Factory pages.";
  if (entry.businessActions !== undefined && !validCustomBusinessGrants(entry.businessActions)) {
    return "Choose valid verified business actions and deletion limits.";
  }
  if (entry.strictDataReads && entry.businessActions === undefined)
    return "Enable verified business action restrictions first.";
  return customRouteGrantError(entry) ?? pageActionGrantError(entry);
}

export function customTypeError(directory: TypeDirectory, entry: CustomUserType, eligible: Set<number>) {
  const others = directory.types.filter((item) => item.id !== entry.id);
  const names = [...COMPANY_ROLE_NAMES, ...others.map((item) => item.name)];
  if (!entry.name.trim() || names.some((name) => name.toLowerCase() === entry.name.trim().toLowerCase())) {
    return "Choose a unique user type name.";
  }
  const grantError = customTypeGrantError(entry);
  if (grantError) return grantError;
  const taken = new Set(others.flatMap((item) => item.members));
  if (
    entry.members.some((id) => !eligible.has(id) || taken.has(id)) ||
    new Set(entry.members).size !== entry.members.length
  ) {
    return "Choose unassigned Normal Users in this company.";
  }
  return null;
}

export function typeOverrides(entry: CustomUserType) {
  const grants = new Set(entry.grants);
  return userOverrideCatalog(CUSTOM_BASE).map(({ key }) => ({ featureKey: key, enabled: grants.has(key) }));
}
