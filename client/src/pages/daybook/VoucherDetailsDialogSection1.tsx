// Extracted from ./VoucherDetailsDialog.tsx
import { Badge } from "@/components/ui/badge";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";
import type { Voucher } from "@/pages/daybook/types";

export function VoucherDetailsDialogSection1({
  formatDisplayDate,
  selectedVoucher,
  isSalesLike,
}: {
  formatDisplayDate: (date: string | Date) => string;
  selectedVoucher: Voucher;
  isSalesLike: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Date</p>
          <p className="text-sm font-medium">{formatDisplayDate(selectedVoucher.voucherDate)}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Type</p>
          <Badge {...getVoucherTypeBadge(selectedVoucher.voucherType)}>{selectedVoucher.voucherType}</Badge>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Description</p>
          <p className="text-sm leading-relaxed">{selectedVoucher.description || "—"}</p>
        </div>
        {isSalesLike && selectedVoucher.locationName && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Location</p>
            <p className="text-sm font-medium">{selectedVoucher.locationName}</p>
          </div>
        )}
      </div>
    </div>
  );
}
