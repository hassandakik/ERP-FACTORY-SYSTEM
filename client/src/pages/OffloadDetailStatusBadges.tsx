// Extracted from ./OffloadDetail.tsx
import { Package, Zap, PauseCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { parseISO } from "date-fns";
import { formatDisplayDate, type OffloadDetailData } from "./OffloadDetailChargeRow";

export function OffloadDetailStatusBadges({
  offload,
  anyVoucherUpdated,
}: {
  offload: OffloadDetailData | undefined;
  anyVoucherUpdated: boolean | undefined;
}) {
  return (
    <>
      <Badge variant="warning" className="gap-1">
        <Package className="w-3 h-3" />
        Offload
      </Badge>
      {offload?.optional && (
        <Badge
          variant="destructive"
          className="bg-destructive-soft text-destructive-soft-foreground border-transparent gap-1"
        >
          <PauseCircle className="w-3 h-3" />
          Suspended
        </Badge>
      )}
      {anyVoucherUpdated && (
        <Badge variant="warning" className="gap-1 text-xs">
          <Zap className="w-3 h-3" />
          Vouchers updated since offload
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
