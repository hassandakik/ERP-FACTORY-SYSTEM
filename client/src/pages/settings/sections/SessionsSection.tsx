import { SessionsHub } from "../SessionsHub";
import { useSettingsAccess } from "../useSettingsAccess";

export default function SessionsSection() {
  const { isDeveloperMode } = useSettingsAccess();
  return <SessionsHub isAdmin={true} isDev={isDeveloperMode} />;
}
