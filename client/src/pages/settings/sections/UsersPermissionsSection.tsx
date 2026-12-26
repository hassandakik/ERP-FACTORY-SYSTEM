import { UsersPermissionsHub } from "../UsersPermissionsHub";
import { useSettingsAccess } from "../useSettingsAccess";

export default function UsersPermissionsSection() {
  const { effectiveRole, appMode } = useSettingsAccess();
  return <UsersPermissionsHub userRole={effectiveRole} appMode={appMode} />;
}
