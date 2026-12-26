// Extracted from ./SystemToolsTab.tsx
import { Sparkles } from "lucide-react";
import { SectionHeading } from "./SystemToolsTabParts";
import { settingsSystemText } from "@/i18n/catalog/settings-system";

export function renderRecoveryDiagnostics() {
  return (
    <SectionHeading
      icon={Sparkles}
      eyebrow={settingsSystemText("settings-system.workspaceTools")}
      title={settingsSystemText("settings-system.recoveryDiagnosticsInsights")}
      description={settingsSystemText("settings-system.openAFocusedTool")}
    />
  );
}
