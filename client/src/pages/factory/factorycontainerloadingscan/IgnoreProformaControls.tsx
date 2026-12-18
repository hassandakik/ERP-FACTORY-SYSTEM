// Direct Ignore Proforma switch for authorized loading users.
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";

export function IgnoreProformaButton({ model }: { model: FactoryContainerLoadingScanModel }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={model.ignoreProforma ? "default" : "outline"}
      onClick={model.toggleIgnoreProforma}
      disabled={!model.canChangeExistingRecords}
      aria-pressed={model.ignoreProforma}
      className={
        model.ignoreProforma
          ? "min-w-0 bg-warning px-2 text-warning-foreground hover:bg-warning/90 sm:px-3"
          : "min-w-0 px-2 text-muted-foreground sm:px-3"
      }
      title={model.tr(model.ignoreProforma ? "ignoreProformaOnTitle" : "ignoreProformaOffTitle")}
      data-testid="button-ignore-proforma"
    >
      <ShieldOff className="h-3.5 w-3.5 shrink-0 sm:me-1.5" />
      <span className="hidden truncate min-[360px]:inline">{model.tr(model.ignoreProforma ? "ignoreOn" : "ignoreProforma")}</span>
    </Button>
  );
}
