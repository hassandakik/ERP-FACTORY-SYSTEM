import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Building2, Plus } from "lucide-react";
import { RoleSummaryRow } from "./RoleSummaryRow";
import { InlineRoleEditor } from "./InlineRoleEditor";
import { RoleAccessToggles } from "./RoleAccessToggles";
import type { Company, Location, UserCompanyRole } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface UserRolesCardProps {
  userId: string;
  companies: Company[];
}

/** Names the role and company about to be removed. */
function RemoveRoleHeader({ roleToDelete, companies }: { roleToDelete: UserCompanyRole | null; companies: Company[] }) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t("settings-users.removeThisRole")}</AlertDialogTitle>
      <AlertDialogDescription>
        {tNode("settings-users.removeTheRoleFrom", {
          role: <strong>{roleToDelete?.role}</strong>,
          name: (
            <strong>
              {companies.find((c) => c.id === roleToDelete?.companyId)?.name ||
                t("settings-users.companyNumber", { id: String(roleToDelete?.companyId) })}
            </strong>
          ),
        })}
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}

export function UserRolesCard({ userId, companies }: UserRolesCardProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const { selectedCompany } = useCompany();
  const [activeEditorRoleId, setActiveEditorRoleId] = useState<number | "new" | null>(null);
  const [roleToDelete, setRoleToDelete] = useState<UserCompanyRole | null>(null);

  const { data: companyRoles = [] } = useQuery<UserCompanyRole[]>({
    queryKey: [`/api/users/${userId}/company-roles`],
    enabled: !!userId,
  });

  // Collect unique companyIds that have POS roles (no hooks in loops)
  const posCompanyIds = useMemo(() => {
    const ids = new Set<number>();
    companyRoles.forEach((r) => {
      if (hasRolePermission(r.role, "pos.terminal") && r.companyId) ids.add(r.companyId);
    });
    return Array.from(ids);
  }, [companyRoles]);

  // Single bulk query for all POS-company locations
  const { data: locationNameMap = {} } = useQuery<Record<number, string>>({
    queryKey: ["/api/locations/bulk-for-roles", posCompanyIds],
    queryFn: async () => {
      const results = await Promise.all(
        posCompanyIds.map(async (cid) => {
          const res = await fetch(`/api/locations?companyId=${cid}`, { credentials: "include" });
          if (!res.ok) return [];
          return res.json() as Promise<Location[]>;
        })
      );
      const map: Record<number, string> = {};
      results.flat().forEach((loc) => {
        map[loc.id] = loc.name;
      });
      return map;
    },
    enabled: posCompanyIds.length > 0,
  });

  // POS roles that need user-location lookup
  const posRoleKeys = useMemo(
    () => companyRoles.filter((r) => hasRolePermission(r.role, "pos.terminal")).map((r) => `${r.id}:${r.companyId}`),
    [companyRoles]
  );

  // Single bulk query for all user-location assignments for POS roles
  const { data: userLocationsMap = {} } = useQuery<Record<number, number[]>>({
    queryKey: ["/api/user-locations/bulk", userId, posRoleKeys],
    queryFn: async () => {
      const posRoles = companyRoles.filter((r) => hasRolePermission(r.role, "pos.terminal"));
      const result: Record<number, number[]> = {};
      await Promise.all(
        posRoles.map(async (r) => {
          const res = await fetch(`/api/user-locations/${userId}/${r.companyId}`, { credentials: "include" });
          if (res.ok) {
            const locs = await res.json();
            result[r.id] = Array.isArray(locs) ? locs.map((l) => l.locationId) : [];
          } else {
            result[r.id] = [];
          }
        })
      );
      return result;
    },
    enabled: posRoleKeys.length > 0,
  });

  const deleteRoleMutation = useSaveAction({
    mutationFn: async (roleId: number) => {
      await apiRequest("DELETE", `/api/user-company-roles/${roleId}`, {});
    },
    invalidate: [[`/api/users/${userId}/company-roles`]],
    success: t("settings-users.roleRemoved"),
    onSaved: () => {
      setRoleToDelete(null);
    },
    errorTitle: t("settings-users.deleteFailed"),
  });

  const activeEditingRole =
    activeEditorRoleId === "new" || activeEditorRoleId === null
      ? null
      : (companyRoles.find((r) => r.id === activeEditorRoleId) ?? null);

  const showEditor = activeEditorRoleId !== null;

  const getLocationNames = (role: UserCompanyRole): string[] => {
    if (!hasRolePermission(role.role, "pos.terminal")) return [];
    const assignedIds = userLocationsMap[role.id] ?? [];
    if (assignedIds.length > 0) {
      return assignedIds.map((id: number) => locationNameMap[id] ?? `#${id}`);
    }
    if (role.assignedLocationId) {
      return [locationNameMap[role.assignedLocationId] ?? `#${role.assignedLocationId}`];
    }
    return [];
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              {t("settings-users.companyRoles")}
            </CardTitle>
            {!showEditor && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setActiveEditorRoleId("new")}
                data-testid={`button-add-role-${userId}`}
              >
                <Plus className="h-3.5 w-3.5" />
                {t("settings-users.addRole")}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {companyRoles.length === 0 && !showEditor && (
            <EmptyState title={t("settings-users.noCompanyRolesAssigned")} />
          )}

          {companyRoles.map((role) => (
            <div key={role.id}>
              <RoleSummaryRow
                role={role}
                companyName={
                  companies.find((c) => c.id === role.companyId)?.name ||
                  t("settings-users.companyNumber", { id: role.companyId })
                }
                locationNames={getLocationNames(role)}
                isEditing={activeEditorRoleId === role.id}
                onEdit={() => setActiveEditorRoleId((prev) => (prev === role.id ? null : role.id))}
                onDelete={() => setRoleToDelete(role)}
              />

              <RoleAccessToggles role={role} userId={userId} selectedCompanyId={selectedCompany?.id} />

              {activeEditorRoleId === role.id && (
                <div className="mt-2">
                  <InlineRoleEditor
                    userId={userId}
                    companies={companies}
                    editingRole={activeEditingRole}
                    onClose={() => setActiveEditorRoleId(null)}
                    onSaved={() => setActiveEditorRoleId(null)}
                  />
                </div>
              )}
            </div>
          ))}

          {activeEditorRoleId === "new" && (
            <InlineRoleEditor
              userId={userId}
              companies={companies}
              editingRole={null}
              onClose={() => setActiveEditorRoleId(null)}
              onSaved={() => setActiveEditorRoleId(null)}
            />
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={!!roleToDelete}
        onOpenChange={(v) => {
          if (!v) setRoleToDelete(null);
        }}
      >
        <AlertDialogContent>
          <RemoveRoleHeader roleToDelete={roleToDelete} companies={companies} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRoleMutation.isPending}>{t("settings-users.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => roleToDelete && deleteRoleMutation.mutate(roleToDelete.id)}
              disabled={deleteRoleMutation.isPending}
              className="bg-destructive text-destructive-foreground"
              data-testid="button-confirm-delete-role"
            >
              {deleteRoleMutation.isPending ? t("settings-users.removing2") : t("settings-users.removeRole")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
