import { PosSetupHub } from "../PosSetupHub";
import { useSettingsAccess } from "../useSettingsAccess";

export default function PosSetupSection() {
  const { effectiveRole } = useSettingsAccess();
  return <PosSetupHub userRole={effectiveRole} />;
}
