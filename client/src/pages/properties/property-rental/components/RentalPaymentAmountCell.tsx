import type { Payment } from "../types";
import { useRentalDisplayMoney } from "../rentalDisplayCurrency";

export function RentalPaymentAmountCell({ payment, emphasized = false }: { payment: Payment; emphasized?: boolean }) {
  const formatMoney = useRentalDisplayMoney();
  const className = "px-2 py-1 text-end tabular-nums" + (emphasized ? " font-medium" : "");
  return <td className={className}>{formatMoney(payment.amount, payment.currency)}</td>;
}
