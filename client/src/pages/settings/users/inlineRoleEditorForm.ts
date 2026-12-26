// Extracted from ./useInlineRoleEditorState.ts: loading, resetting and saving the inline role form.
import { defined } from "@shared/defined";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Location, UserCompanyRole } from "@shared/schema";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

type Setter<T> = Dispatch<SetStateAction<T>>;

export interface RoleFormSetters {
  setCompanyId: Setter<number>;
  setRole: Setter<string>;
  setAssignedLocationId: Setter<number | undefined>;
  setSelectedLocationIds: Setter<number[]>;
  setLocationCashAccounts: Setter<Record<number, number | undefined>>;
  setPosStation: Setter<number | undefined>;
  setDaybookEditDays: Setter<number>;
  setCanSellNegativeStock: Setter<boolean>;
  setPosViewOnly: Setter<boolean>;
  setCanAccessCustomers: Setter<boolean>;
  setCanDeleteRecords: Setter<boolean>;
}

async function loadRoleList<T>(path: string): Promise<T[]> {
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to load " + path);
  const rows: unknown = await res.json();
  return Array.isArray(rows) ? rows : [];
}

/** A POS role's assigned locations and per-location cash accounts, loaded into the form. */
async function loadPosLocationAssignments(editingRole: UserCompanyRole, setters: RoleFormSetters) {
  const { userId, companyId, assignedLocationId } = editingRole;
  try {
    const [locations, mappings] = await Promise.all([
      loadRoleList<{ locationId: number }>(`/api/user-locations/${userId}/${companyId}`),
      loadRoleList<{ locationId: number; cashAccountId: number }>(
        `/api/user-location-cash-accounts/${userId}/${companyId}`
      ),
    ]);
    // The first selected location is the primary one; the server lists them in no particular order.
    const ids = locations.map((l) => l.locationId);
    const isPrimary = (id: number) => id === assignedLocationId;
    const primaryFirst = [...ids.filter(isPrimary), ...ids.filter((id) => !isPrimary(id))];
    setters.setSelectedLocationIds(ids.length === 0 && assignedLocationId ? [assignedLocationId] : primaryFirst);
    setters.setLocationCashAccounts(Object.fromEntries(mappings.map((m) => [m.locationId, m.cashAccountId])));
  } catch {
    // Saving a partial list would remove the user's other locations, so nothing is preselected.
    setters.setSelectedLocationIds([]);
    setters.setLocationCashAccounts({});
    toast({
      title: settingsUsersText("settings-users.couldNotLoadThis"),
      description: settingsUsersText("settings-users.closeAndReopenThis"),
      variant: "destructive",
    });
  }
}

export function applyEditingRole(editingRole: UserCompanyRole, setters: RoleFormSetters) {
  setters.setCompanyId(editingRole.companyId);
  setters.setRole(editingRole.role);
  setters.setAssignedLocationId(editingRole.assignedLocationId ?? undefined);
  setters.setPosStation(editingRole.posStation ?? undefined);
  setters.setDaybookEditDays(editingRole.daybookEditDays ?? 0);
  setters.setCanSellNegativeStock(editingRole.canSellNegativeStock ?? false);
  setters.setPosViewOnly(editingRole.posViewOnly ?? false);
  setters.setCanAccessCustomers(editingRole.canAccessCustomers ?? false);
  setters.setCanDeleteRecords(editingRole.canDeleteRecords ?? false);

  if (hasRolePermission(editingRole.role, "pos.terminal")) {
    void loadPosLocationAssignments(editingRole, setters);
  } else {
    setters.setSelectedLocationIds([]);
    setters.setLocationCashAccounts({});
  }
}

export function resetRoleForm(companyId: number, setters: RoleFormSetters) {
  setters.setCompanyId(companyId);
  setters.setRole("Manager");
  setters.setAssignedLocationId(undefined);
  setters.setSelectedLocationIds([]);
  setters.setLocationCashAccounts({});
  setters.setPosStation(undefined);
  setters.setDaybookEditDays(0);
  setters.setCanSellNegativeStock(false);
  setters.setPosViewOnly(false);
  setters.setCanAccessCustomers(false);
  setters.setCanDeleteRecords(false);
}

export interface RoleSaveInput {
  userId: string;
  companyId: number;
  role: string;
  editingRole: UserCompanyRole | null;
  isEditing: boolean;
  isPOS: boolean;
  isTester: boolean;
  isCreateOnly: boolean;
  assignedLocationId: number | undefined;
  selectedLocationIds: number[];
  locationCashAccounts: Record<number, number | undefined>;
  locations: Location[];
  posStation: number | undefined;
  daybookEditDays: number;
  canSellNegativeStock: boolean;
  posViewOnly: boolean;
  canAccessCustomers: boolean;
  canDeleteRecords: boolean;
}

function assertPosCashAccounts(input: RoleSaveInput) {
  const { isPOS, selectedLocationIds, posViewOnly, locationCashAccounts, locations } = input;
  if (isPOS && selectedLocationIds.length > 0) {
    // When posViewOnly, only the primary (first) location needs a cash account.
    // Without posViewOnly, all selected locations need one.
    const locationsNeedingCash = posViewOnly ? selectedLocationIds.slice(0, 1) : selectedLocationIds;
    const missing = locationsNeedingCash.filter((id) => !locationCashAccounts[id]);
    if (missing.length > 0) {
      const locNames = missing.map((id) => {
        const loc = locations.find((l) => l.id === id);
        return loc?.name || settingsUsersText("settings-users.location", { id: String(id) });
      });
      throw new Error(
        settingsUsersText("settings-users.cashAccountRequiredFor", { locNames: String(locNames.join(", ")) })
      );
    }
  }
}

function roleAssignmentPayload(input: RoleSaveInput) {
  const { userId, companyId, role, isPOS, isTester, isCreateOnly, selectedLocationIds, assignedLocationId } = input;
  const primary = selectedLocationIds[0] ?? assignedLocationId;
  return {
    userId,
    companyId,
    role,
    assignedLocationId: isPOS ? primary : undefined,
    posStation: isPOS ? input.posStation : undefined,
    // Create Only never edits existing records, so it never gets a backdating window.
    daybookEditDays: isCreateOnly ? 0 : input.daybookEditDays,
    cashAccountId: undefined,
    canSellNegativeStock: input.canSellNegativeStock,
    posViewOnly: isPOS ? input.posViewOnly : false,
    canAccessCustomers: isPOS ? input.canAccessCustomers : Boolean(input.editingRole?.canAccessCustomers),
    canDeleteRecords: hasRolePermission(role, "company.manager") || isTester ? input.canDeleteRecords : false,
  };
}

async function savePosLocationAssignments(input: RoleSaveInput) {
  const { isPOS, selectedLocationIds, userId, companyId, locationCashAccounts } = input;
  if (isPOS && selectedLocationIds.length > 0) {
    await apiRequest("PUT", `/api/user-locations/${userId}/${companyId}`, {
      locationIds: selectedLocationIds,
    });
    const mappings = selectedLocationIds
      .filter((id) => locationCashAccounts[id])
      .map((id) => ({ locationId: id, cashAccountId: locationCashAccounts[id] }));
    await apiRequest("PUT", `/api/user-location-cash-accounts/${userId}/${companyId}`, {
      mappings,
    });
  }
}

/** Creates or updates the company role, then the POS locations and cash accounts. */
export async function saveRoleAssignment(input: RoleSaveInput) {
  assertPosCashAccounts(input);

  const payload = roleAssignmentPayload(input);

  if (input.isEditing) {
    await apiRequest("PATCH", `/api/user-company-roles/${defined(input.editingRole, "edited role").id}`, payload);
  } else {
    await apiRequest("POST", "/api/user-company-roles", payload);
  }

  await savePosLocationAssignments(input);
}
