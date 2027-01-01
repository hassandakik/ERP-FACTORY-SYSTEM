import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { formatTrackingDay } from "@/lib/format/dates";
import type { DisplayRow } from "../types";

/** The day a shipping container was finalized, or that it is still open. */
export function FinalizedBadge({ finalizedDate }: Pick<DisplayRow, "finalizedDate">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  if (!finalizedDate) return <Badge variant="muted">{t("factory-production.notFinalized")}</Badge>;
  return (
    <Badge variant="success">
      <CheckCircle2 className="me-1 h-3 w-3" /> {formatTrackingDay(finalizedDate)}
    </Badge>
  );
}
