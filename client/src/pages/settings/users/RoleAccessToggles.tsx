import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { UserCompanyRole } from "@shared/schema";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";
import { PosInventoryCostAccessToggle } from "./PosInventoryCostAccessToggle";
import { ReportBuilderAccessToggle } from "./ReportBuilderAccessToggle";

interface Props {
  role: UserCompanyRole;
  userId: string;
  selectedCompanyId: number | undefined;
}

/** Per-user access switches for a role in the currently selected company. Named
 * permissions are saved against the active company, so other companies' roles
 * show no switch. */
export function RoleAccessToggles({ role, userId, selectedCompanyId }: Props) {
  const companyId = Number(role.companyId);
  if (companyId !== Number(selectedCompanyId)) return null;
  if (hasRolePermission(role.role, "pos.terminal"))
    return (
      <div className="mt-2">
        <PosInventoryCostAccessToggle userId={userId} companyId={companyId} />
      </div>
    );
  if (isReportPilotRole(role.role))
    return (
      <div className="mt-2">
        <ReportBuilderAccessToggle userId={userId} companyId={companyId} />
      </div>
    );
  return null;
}
