// Extracted from ./UnifiedRentalAccounting.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import type { Payment } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";

/** Columns of the posted / scheduled payment allocations table. */
export function unifiedRentalPaymentColumns(voucherLink: (n: number) => string): DataTableColumn<Payment>[] {
  return [
    { id: "date", header: "Paid / planned date", cell: (p) => p.date },
    {
      id: "period",
      header: "Period",
      phone: "title",
      cell: (p) => (
        <>
          {p.period}
          {p.isGuaranteeActivity && <div className="text-xs">Deposit activity, not rent</div>}
        </>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      cell: (p) => (
        <>
          {p.amount} {p.currency}
        </>
      ),
    },
    { id: "rate", header: "Recorded FX", cell: (p) => p.historicalRate },
    {
      id: "posting",
      header: "Posting",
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
