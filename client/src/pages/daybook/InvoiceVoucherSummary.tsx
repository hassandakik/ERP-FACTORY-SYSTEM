// Extracted from ./VoucherDetailsDialog.tsx
import { Badge } from "@/components/ui/badge";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";
import type { Voucher } from "@/pages/daybook/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export function InvoiceVoucherSummary({
  formatDisplayDate,
  selectedVoucher,
  isSalesLike,
}: {
  formatDisplayDate: (date: string | Date) => string;
  selectedVoucher: Voucher;
  isSalesLike: boolean;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("daybook.date")}</p>
          <p className="text-sm font-medium">{formatDisplayDate(selectedVoucher.voucherDate)}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("daybook.type")}</p>
          <Badge {...getVoucherTypeBadge(selectedVoucher.voucherType)}>{selectedVoucher.voucherType}</Badge>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("daybook.description")}</p>
          <p className="text-sm leading-relaxed">{selectedVoucher.description || "—"}</p>
        </div>
        {isSalesLike && selectedVoucher.locationName && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">{t("daybook.location")}</p>
            <p className="text-sm font-medium">{selectedVoucher.locationName}</p>
          </div>
        )}
      </div>
    </div>
  );
}
