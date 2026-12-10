// Extracted from ./ProformaProgressPanel.tsx
import { CheckCircle, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProformaLineStatus } from "@/lib/proformaCapacity";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";

export const STATUS_ORDER: Record<ProformaLineStatus, number> = {
  overloaded: 0,
  short: 1,
  none: 2,
  fulfilled: 3,
  reference: 4,
};

export const BADGE_BASE = "rounded-md text-[11px] no-default-hover-elevate no-default-active-elevate";

export function StatusBadge({
  status,
  model,
}: {
  status: ProformaLineStatus;
  model: FactoryContainerLoadingScanModel;
}) {
  if (status === "fulfilled") {
    return (
      <Badge
        variant="outline"
        className={`border-transparent bg-success-soft text-success-soft-foreground ${BADGE_BASE}`}
      >
        <CheckCircle className="mr-1 h-3 w-3" />
        {model.tr("loaded")}
      </Badge>
    );
  }

  if (status === "overloaded") {
    return (
      <Badge
        variant="outline"
        className={`border-transparent bg-warning-soft text-warning-soft-foreground ${BADGE_BASE}`}
      >
        {model.tr("overloaded")}
      </Badge>
    );
  }

  if (status === "short") {
    return (
      <Badge
        variant="outline"
        className={`border-transparent bg-warning-soft text-warning-soft-foreground ${BADGE_BASE}`}
      >
        {model.tr("lessLoaded")}
      </Badge>
    );
  }

  if (status === "none") {
    return (
      <Badge
        variant="outline"
        className={`border-transparent bg-destructive-soft text-destructive-soft-foreground ${BADGE_BASE}`}
      >
        {model.tr("missing")}
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className={`${BADGE_BASE} text-muted-foreground`}>
      <Info className="mr-1 h-3 w-3" />
      {model.tr("onProforma")}
    </Badge>
  );
}
