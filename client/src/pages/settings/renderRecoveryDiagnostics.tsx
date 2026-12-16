// Extracted from ./SystemToolsTab.tsx
import { Sparkles } from "lucide-react";
import { SectionHeading } from "./SystemToolsTabParts";

export function renderRecoveryDiagnostics() {
  return (
    <SectionHeading
      icon={Sparkles}
      eyebrow="Workspace tools"
      title="Recovery, diagnostics & insights"
      description="Open a focused tool only when you need to inspect or change system data."
    />
  );
}
