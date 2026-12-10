import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Users } from "lucide-react";
import { RolePermissionMatrix } from "./RolePermissionMatrix";
import { PermissionChangeAudit } from "./PermissionChangeAudit";
import { UsersSection } from "./UsersSection";

interface UsersPermissionsHubProps {
  userRole?: string;
  appMode?: string;
}

export function UsersPermissionsHub({ appMode, userRole }: UsersPermissionsHubProps) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold flex items-center gap-2">
          <Users className="h-6 w-6" />
          Users &amp; Permissions
        </h2>
        <p className="text-muted-foreground text-sm mt-1">Manage users and role assignments.</p>
      </div>

      <UsersSection appMode={appMode} />
      {hasRolePermission(userRole, "system.developer") && <RolePermissionMatrix />}
      {hasRolePermission(userRole, "system.developer") && <PermissionChangeAudit />}
    </div>
  );
}
