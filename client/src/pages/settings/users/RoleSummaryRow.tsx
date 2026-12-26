import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, MapPin, Monitor, Calendar, PackageMinus, ShieldCheck, Users } from "lucide-react";
import { AdvancedRestrictionsPanel } from "@/components/AdvancedRestrictionsPanel";
import type { UserCompanyRole } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog, SettingsUsersMessage, settingsUsersText } from "@/i18n/catalog/settings-users";

interface RoleSummaryRowProps {
  role: UserCompanyRole;
  companyName: string;
  locationNames: string[];
  isEditing: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

const NON_RESTRICTABLE_ROLES = ["Developer", "Admin"];

function countActivePermissions(role: string, permissions: Record<string, unknown>[]): number {
  const isNormal = hasRolePermission(role, "company.normal_user");
  return permissions.filter((p) => {
    if (p.role !== role) return false;
    return isNormal ? p.enabled === true : p.enabled === false;
  }).length;
}

function getRoleBadgeClass(role: string): string {
  switch (role?.toLowerCase()) {
    case "developer":
      return "border-border bg-muted text-foreground";
    case "admin":
      return "border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-300";
    case "owner":
      return "border-violet-300 bg-violet-100 text-violet-700 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-300";
    case "manager":
      return "border-warning-soft-border bg-warning-soft text-warning-soft-foreground";
    case "erp tester":
      return "border-cyan-300 bg-cyan-100 text-cyan-700 dark:border-cyan-700 dark:bg-cyan-950 dark:text-cyan-300";
    case "pos":
      return "border-success-soft-border bg-success-soft text-success-soft-foreground";
    case "view only":
      return "border-sky-300 bg-sky-100 text-sky-700 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

/** Removes the role. */
function DeleteRoleButton({ onDelete, role }: { onDelete: () => void; role: Pick<UserCompanyRole, "id"> }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <Button
      aria-label={t("settings-users.delete")}
      variant="ghost"
      size="icon"
      className="text-destructive"
      onClick={onDelete}
      data-testid={`button-delete-role-${role.id}`}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  );
}

export function RoleSummaryRow({ role, companyName, locationNames, isEditing, onEdit, onDelete }: RoleSummaryRowProps) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  const [restrictionsOpen, setRestrictionsOpen] = useState(false);
  const isPOS = hasRolePermission(role.role, "pos.terminal");
  const canShowRestrictions = !NON_RESTRICTABLE_ROLES.includes(role.role) && !!role.companyId;

  const { data: allPermissions = [] } = useQuery({
    queryKey: ["/api/settings/role-permissions", role.companyId],
    queryFn: async () => {
      const res = await fetch(`/api/settings/role-permissions?companyId=${role.companyId}`, { credentials: "include" });
      if (!res.ok) throw new Error(settingsUsersText("settings-users.failedToLoadPermissions"));
      return res.json();
    },
    enabled: canShowRestrictions,
  });

  const customCount = useMemo(
    () => (canShowRestrictions ? countActivePermissions(role.role, allPermissions) : 0),
    [role.role, allPermissions, canShowRestrictions]
  );
  const renderBadge = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="break-words text-sm font-semibold">{companyName}</span>
      <Badge variant="outline" className={`text-xs ${getRoleBadgeClass(role.role)}`}>
        {role.role}
      </Badge>
      {hasRolePermission(role.role, "restricted.view_only") && (
        <span className="text-xs text-muted-foreground">{t("settings-users.readOnlyInErp")}</span>
      )}
      {hasRolePermission(role.role, "restricted.create_only") && (
        <span className="text-xs text-muted-foreground">{t("settings-users.addNewRecordsOnly")}</span>
      )}
      {customCount > 0 && (
        <Badge variant="secondary" className="text-xs font-normal">
          {tNode("settings-users.custom", {
            customCount,
            value: hasRolePermission(role.role, "company.normal_user")
              ? t("settings-users.granted")
              : t("settings-users.restricted"),
          })}
        </Badge>
      )}
    </div>
  );
  return (
    <div
      className={`min-w-0 rounded-xl border bg-card transition-colors ${isEditing ? "border-primary/50 bg-accent/30" : ""}`}
      data-testid={`role-item-${role.id}`}
    >
      {/* Main row */}
      <div className="flex flex-wrap items-start gap-3 p-3">
        <div className="min-w-0 flex-1 basis-44 space-y-2">
          {renderBadge()}

          {(isPOS || role.daybookEditDays > 0 || role.canSellNegativeStock) && (
            <div className="flex items-center gap-3 flex-wrap">
              {renderPosLocations(isPOS, locationNames)}
              {isPOS && role.posStation && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Monitor className="h-3 w-3 shrink-0" />
                  {tNode("settings-users.station", { posStation: role.posStation })}
                </span>
              )}
              {role.daybookEditDays > 0 && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Calendar className="h-3 w-3 shrink-0" />
                  {tNode("settings-users.dEditWindow", { daybookEditDays: role.daybookEditDays })}
                </span>
              )}
              {role.canSellNegativeStock && (
                <span className="flex items-center gap-1 text-xs text-warning-soft-foreground">
                  <PackageMinus className="h-3 w-3 shrink-0" />
                  {t("settings-users.canSell0Stock")}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 [&_button]:h-11 [&_button]:w-11">
          {canShowRestrictions && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setRestrictionsOpen((v) => !v)}
              title={t("settings-users.advancedRestrictions")}
              aria-label={t("settings-users.advancedRestrictions")}
              aria-expanded={restrictionsOpen}
              data-testid={`button-restrictions-${role.id}`}
              className={restrictionsOpen ? "text-primary" : ""}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            aria-label={t("settings-users.edit")}
            variant="ghost"
            size="icon"
            onClick={onEdit}
            data-testid={`button-edit-role-${role.id}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <DeleteRoleButton onDelete={onDelete} role={role} />
        </div>
      </div>

      {/* Advanced Restrictions collapsible */}
      {canShowRestrictions && restrictionsOpen && (
        <div className="border-t px-3 py-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("settings-users.advancedRestrictions")}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 px-3 text-sm"
              onClick={() => setRestrictionsOpen(false)}
              data-testid={`button-close-restrictions-${role.id}`}
            >
              {t("settings-users.close")}
            </Button>
          </div>
          <RestrictionScopeNotice roleName={role.role} companyName={companyName} />
          <AdvancedRestrictionsPanel role={role.role} companyId={role.companyId} companyName={companyName} />
        </div>
      )}
    </div>
  );
}

function renderPosLocations(isPOS: boolean, locationNames: string[]) {
  return (
    isPOS &&
    locationNames.length > 0 && (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="h-3 w-3 shrink-0" />
        {locationNames.length === 1 ? (
          locationNames[0]
        ) : (
          <SettingsUsersMessage k="settings-users.locations" params={{ count: String(locationNames.length) }} />
        )}
      </span>
    )
  );
}

function RestrictionScopeNotice({ roleName, companyName }: { roleName: string; companyName: string }) {
  const { tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="flex items-start gap-2 rounded-md border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 px-3 py-2 text-xs text-violet-700 dark:text-violet-300 mb-3">
      <Users className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        {tNode("settings-users.theseRestrictionsApplyTo2", {
          strong: <strong>{tNode("settings-users.allUsers", { roleName })}</strong>,
          companyName,
        })}
      </span>
    </div>
  );
}
