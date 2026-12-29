import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { CustomUserTypes } from "./users/CustomUserTypes";
import { Users } from "lucide-react";
import { RolePermissionMatrix } from "./RolePermissionMatrix";
import { PermissionChangeAudit } from "./PermissionChangeAudit";
import { UsersSection } from "./UsersSection";
import { JnahTemporaryMembershipCard } from "./users/JnahTemporaryMembershipCard";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface UsersPermissionsHubProps {
  userRole?: string;
  appMode?: string;
}

export function UsersPermissionsHub({ appMode, userRole }: UsersPermissionsHubProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-4">
      <div>
        <SectionHeading>
          <Users className="h-6 w-6" />
          {t("settings-users.usersPermissions")}
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">{t("settings-users.manageUsersAndRole")}</p>
      </div>

      {hasRolePermission(userRole, "system.admin") && <CustomUserTypes />}
      <JnahTemporaryMembershipCard />
      <UsersSection appMode={appMode} />
      {hasRolePermission(userRole, "system.developer") && <RolePermissionMatrix />}
      {hasRolePermission(userRole, "system.developer") && <PermissionChangeAudit />}
    </div>
  );
}
