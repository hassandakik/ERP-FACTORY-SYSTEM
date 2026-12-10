/** One row of the classic Rental Payments Log table (ERP and Factory rentals). */
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MoneyAmount } from "@/components/MoneyAmount";
import { AlertTriangle, Trash2 } from "lucide-react";
import type { RentalModule } from "@/properties/config/rentalModulePolicy";
import { rentalPaymentDateLabel, mayOfferRentalPaymentDelete } from "@/properties/config/rentalPaymentPresentation";
import { MONTH_NAMES, type PaymentRow } from "./RentalPaymentsLogModel";

function VoucherCell({ voucherId }: { voucherId: PaymentRow["voucherId"] }) {
  return (
    <td className="px-3 py-2">
      {voucherId ? (
        <span className="text-xs text-muted-foreground font-mono">#{voucherId}</span>
      ) : (
        <span
          className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"
          title="No accounting entry — payment was recorded without a cash account"
        >
          <AlertTriangle className="h-3 w-3" />
          No entry
        </span>
      )}
    </td>
  );
}

function PaymentRowAction({
  p,
  rentalModule,
  canChange,
  onDelete,
}: {
  p: PaymentRow;
  rentalModule: RentalModule;
  canChange: boolean;
  onDelete: (payment: PaymentRow) => void;
}) {
  if (!mayOfferRentalPaymentDelete(p.sourceModule, p.readOnly, rentalModule)) {
    return (
      <span
        className="text-xs text-muted-foreground"
        title="Original posted guarantee voucher; no editable payment record exists."
      >
        Read-only
      </span>
    );
  }
  if (!canChange) return null;
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => onDelete(p)}
      aria-label="Delete payment"
      data-testid={`button-delete-payment-${p.id}`}
    >
      <Trash2 className="h-4 w-4 text-destructive" />
    </Button>
  );
}

export function RentalPaymentsLogRow({
  p,
  striped,
  rentalModule,
  canChange,
  onDelete,
}: {
  p: PaymentRow;
  striped: boolean;
  rentalModule: RentalModule;
  canChange: boolean;
  onDelete: (payment: PaymentRow) => void;
}) {
  return (
    <tr className={`border-t ${striped ? "bg-muted/20" : ""}`} data-testid={`row-payment-${p.id}`}>
      <td className="px-3 py-2 tabular-nums text-sm">{rentalPaymentDateLabel(p.paymentDate)}</td>
      <td className="px-3 py-2 font-medium">{p.tenantName ?? "—"}</td>
      <td className="px-3 py-2">
        <span className="font-mono text-xs">{p.unitNumber ?? "—"}</span>
        {p.locationGroup && (
          <Badge variant="outline" className="ml-1.5 text-xs">
            {p.locationGroup}
          </Badge>
        )}
      </td>
      <td className="px-3 py-2 text-right tabular-nums font-semibold text-green-700 dark:text-green-400">
        {p.currency?.trim() ? (
          <MoneyAmount amount={p.amount} currency={p.currency} />
        ) : (
          <span title="Recorded currency not verified">{p.amount} (currency unverified)</span>
        )}
      </td>

      <td className="px-3 py-2 text-xs text-muted-foreground">
        {MONTH_NAMES[p.forMonth]} {p.forYear}
      </td>
      <td className="px-3 py-2 text-xs text-muted-foreground">
        {p.readOnly && (
          <Badge variant="outline" className="mr-2 text-[11px]">
            Voucher-only guarantee receipt
          </Badge>
        )}
        {p.notes ?? ""}
      </td>
      <VoucherCell voucherId={p.voucherId} />
      <td className="px-2 py-1 text-right">
        <PaymentRowAction p={p} rentalModule={rentalModule} canChange={canChange} onDelete={onDelete} />
      </td>
    </tr>
  );
}
