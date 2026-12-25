// Extracted from ./OffloadDetail.tsx
import { Package, Zap, PauseCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { parseISO } from "date-fns";
import { formatDisplayDate, type OffloadDetailData } from "./OffloadDetailChargeRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

export function OffloadDetailStatusBadges({
  offload,
  anyVoucherUpdated,
}: {
  offload: OffloadDetailData | undefined;
  anyVoucherUpdated: boolean | undefined;
}) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  return (
    <>
      <Badge variant="warning" className="gap-1">
        <Package className="w-3 h-3" />
        {t("offload-detail.offload")}
      </Badge>
      {offload?.optional && (
        <Badge
          variant="destructive"
          className="bg-destructive-soft text-destructive-soft-foreground border-transparent gap-1"
        >
          <PauseCircle className="w-3 h-3" />
          {t("offload-detail.suspended")}
        </Badge>
      )}
      {anyVoucherUpdated && (
        <Badge variant="warning" className="gap-1 text-xs">
          <Zap className="w-3 h-3" />
          {t("offload-detail.vouchersUpdatedSince")}
        </Badge>
      )}
      {offload && (
        <span>
          {formatDisplayDate(parseISO(offload.offloadedAt.slice(0, 10)))}
          {offload.locationName ? ` — ${offload.locationName}` : ""}
        </span>
      )}
    </>
  );
}
