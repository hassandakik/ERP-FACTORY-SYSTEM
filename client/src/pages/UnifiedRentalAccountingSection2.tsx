// Extracted from ./UnifiedRentalAccounting.tsx
import type { Payment } from "@/pages/useUnifiedRentalAccountingStateTypes";

export function UnifiedRentalAccountingSection2({
  p,
  voucherLink,
}: {
  p: Payment;
  voucherLink: (n: number) => string;
}) {
  return (
    <tr className="border-b">
      <td className="p-2">{p.date}</td>
      <td className="p-2">
        {p.period}
        {p.isGuaranteeActivity && <div className="text-xs">Deposit activity, not rent</div>}
      </td>
      <td className="p-2">
        {p.amount} {p.currency}
      </td>
      <td className="p-2">{p.historicalRate}</td>
      <td className="p-2">
        {p.status}
        {p.voucherId && (
          <div>
            <a className="underline" href={voucherLink(p.voucherId)}>
              {p.voucherNumber || "#" + p.voucherId}
            </a>
          </div>
        )}
      </td>
    </tr>
  );
}
