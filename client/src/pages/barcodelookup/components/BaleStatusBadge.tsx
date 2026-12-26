/**
 * BaleStatusBadge — extracted sub-component.
 *
 * Extracted from BarcodeLookup.tsx during the Phase 4 god-file split.
 */
import { CheckCircle2, AlertCircle, XCircle, ArchiveX, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";

export function BaleStatusBadge({ status }: { status: string }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: LucideIcon }
  > = {
    IN_STOCK: { label: t("barcodelookup.inStock"), variant: "default", icon: CheckCircle2 },
    LOST: { label: t("barcodelookup.lost"), variant: "destructive", icon: AlertCircle },
    LOADING: { label: t("barcodelookup.loading"), variant: "outline", icon: AlertCircle },
    RESERVED_FOR_ORDER: { label: t("barcodelookup.reservedForOrder"), variant: "outline", icon: AlertCircle },
    SOLD: { label: t("barcodelookup.sold"), variant: "secondary", icon: ArchiveX },
    FINALIZED: { label: t("barcodelookup.finalized2"), variant: "secondary", icon: CheckCircle2 },
    DISPATCHED: { label: t("barcodelookup.dispatched"), variant: "secondary", icon: XCircle },
    DELETED: { label: t("barcodelookup.deleted"), variant: "destructive", icon: XCircle },
    REMOVED: { label: t("barcodelookup.deleted"), variant: "destructive", icon: XCircle },
    PENDING_PRESSING: { label: t("barcodelookup.pendingPressing"), variant: "outline", icon: AlertCircle },
  };
  const info = map[status] || { label: status, variant: "outline" as const, icon: AlertCircle };
  const Icon = info.icon;
  return (
    <Badge
      variant={info.variant}
      className={
        status === "SOLD"
          ? "gap-1 border border-success-soft-border bg-success-soft font-semibold text-success-soft-foreground"
          : "gap-1"
      }
      data-testid="badge-bale-status"
    >
      <Icon className="h-3 w-3" />
      {info.label}
    </Badge>
  );
}
