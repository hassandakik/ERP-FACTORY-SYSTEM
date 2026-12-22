import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { CustomUserTypes } from "./users/CustomUserTypes";
import { Users } from "lucide-react";
import { RolePermissionMatrix } from "./RolePermissionMatrix";
import { PermissionChangeAudit } from "./PermissionChangeAudit";
import { UsersSection } from "./UsersSection";
import { SectionHeading } from "@/components/ui/section-heading";

interface UsersPermissionsHubProps {
  userRole?: string;
  appMode?: string;
}

export function UsersPermissionsHub({ appMode, userRole }: UsersPermissionsHubProps) {
  return (
    <div className="space-y-4">
      <div>
        <SectionHeading>
          <Users className="h-6 w-6" />
          Users &amp; Permissions
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">Manage users and role assignments.</p>
      </div>

      {hasRolePermission(userRole, "system.admin") && <CustomUserTypes />}
      <UsersSection appMode={appMode} />
      {hasRolePermission(userRole, "system.developer") && <RolePermissionMatrix />}
      {hasRolePermission(userRole, "system.developer") && <PermissionChangeAudit />}
    </div>
  );
}
