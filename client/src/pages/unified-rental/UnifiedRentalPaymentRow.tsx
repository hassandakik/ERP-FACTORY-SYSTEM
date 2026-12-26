// Extracted from ./UnifiedRentalAccounting.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import type { Payment } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";
import { UnifiedRentalMessage, unifiedRentalText } from "@/i18n/catalog/unified-rental";

/** Columns of the posted / scheduled payment allocations table. */
export function unifiedRentalPaymentColumns(voucherLink: (n: number) => string): DataTableColumn<Payment>[] {
  return [
    { id: "date", header: unifiedRentalText("unified-rental.paidPlannedDate"), cell: (p) => p.date },
    {
      id: "period",
      header: unifiedRentalText("unified-rental.period"),
      phone: "title",
      cell: (p) => (
        <>
          {p.period}
          {p.isGuaranteeActivity && (
            <div className="text-xs">
              <UnifiedRentalMessage k="unified-rental.depositActivityNotRent" />
            </div>
          )}
        </>
      ),
    },
    {
      id: "amount",
      header: unifiedRentalText("unified-rental.amount"),
      cell: (p) => (
        <>
          {p.amount} {p.currency}
        </>
      ),
    },
    { id: "rate", header: unifiedRentalText("unified-rental.recordedFx"), cell: (p) => p.historicalRate },
    {
      id: "posting",
      header: unifiedRentalText("unified-rental.posting"),
      cell: (p) => (
        <>
          {p.status}
          {p.voucherId && (
            <div>
              <a className="underline" href={voucherLink(p.voucherId)}>
                {p.voucherNumber || "#" + p.voucherId}
              </a>
            </div>
          )}
        </>
      ),
    },
  ];
}
