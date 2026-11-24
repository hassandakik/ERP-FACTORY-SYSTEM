// Extracted from ./FactorySettingsView.tsx
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { ToggleRight } from "lucide-react";
import type { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";

export function FactorySettingsEnableAllButton({
  handleEnableAll,
  mutation,
}: {
  handleEnableAll: () => void;
  mutation: ReturnType<typeof useFactorySettingsViewBindings>["mutation"];
}) {
  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <PageHeader title="Factory Settings" subtitle="Toggle factory intelligence features on or off" />
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          onClick={handleEnableAll}
          disabled={mutation.isPending}
          data-testid="button-enable-all"
        >
          <ToggleRight className="h-4 w-4 mr-2" />
          Enable All
        </Button>
      </div>
    </div>
  );
}
