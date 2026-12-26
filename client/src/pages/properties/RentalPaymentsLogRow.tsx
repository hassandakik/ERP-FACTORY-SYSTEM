import { monthShortName } from "@/lib/format/dates";
/** One row of the classic Rental Payments Log table (ERP and Factory rentals). */
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MoneyAmount } from "@/components/MoneyAmount";
import { AlertTriangle, Trash2 } from "lucide-react";
import type { RentalModule } from "@/pages/properties/config/rentalModulePolicy";
import {
  rentalPaymentDateLabel,
  mayOfferRentalPaymentDelete,
} from "@/pages/properties/config/rentalPaymentPresentation";
import { type PaymentRow } from "./RentalPaymentsLogModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";

function VoucherCell({ voucherId }: { voucherId: PaymentRow["voucherId"] }) {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <td className="px-3 py-2">
      {voucherId ? (
        <span className="text-xs text-muted-foreground font-mono">#{voucherId}</span>
      ) : (
        <span
          className="inline-flex items-center gap-1 text-xs text-warning-soft-foreground"
          title={t("properties.noAccountingEntryPayment")}
        >
          <AlertTriangle className="h-3 w-3" />
          {t("properties.noEntry")}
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
  const { t } = useModuleTranslation(propertiesCatalog);
  if (!mayOfferRentalPaymentDelete(p.sourceModule, p.readOnly, rentalModule)) {
    return (
      <span className="text-xs text-muted-foreground" title={t("properties.originalPostedGuaranteeVoucher")}>
        {t("properties.readOnly")}
      </span>
    );
  }
  if (!canChange) return null;
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => onDelete(p)}
      aria-label={t("properties.deletePayment")}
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
  const { t, tNode } = useModuleTranslation(propertiesCatalog);
  return (
    <tr className={`border-t ${striped ? "bg-muted/20" : ""}`} data-testid={`row-payment-${p.id}`}>
      <td className="px-3 py-2 tabular-nums text-sm">{rentalPaymentDateLabel(p.paymentDate)}</td>
      <td className="px-3 py-2 font-medium">{p.tenantName ?? "—"}</td>
      <td className="px-3 py-2">
        <span className="font-mono text-xs">{p.unitNumber ?? "—"}</span>
        {p.locationGroup && (
          <Badge variant="outline" className="ms-1.5 text-xs">
            {p.locationGroup}
          </Badge>
        )}
      </td>
      <td className="px-3 py-2 text-end tabular-nums font-semibold text-success-soft-foreground">
        {p.currency?.trim() ? (
          <MoneyAmount amount={p.amount} currency={p.currency} />
        ) : (
          <span title={t("properties.recordedCurrencyNotVerified")}>
            {tNode("properties.currencyUnverified", { amount: p.amount })}
          </span>
        )}
      </td>

      <td className="px-3 py-2 text-xs text-muted-foreground">
        {monthShortName(p.forMonth)} {p.forYear}
      </td>
      <td className="px-3 py-2 text-xs text-muted-foreground">
        {p.readOnly && (
          <Badge variant="outline" className="me-2 text-[11px]">
            {t("properties.voucherOnlyGuaranteeReceipt")}
          </Badge>
        )}
        {p.notes ?? ""}
      </td>
      <VoucherCell voucherId={p.voucherId} />
      <td className="px-2 py-1 text-end">
        <PaymentRowAction p={p} rentalModule={rentalModule} canChange={canChange} onDelete={onDelete} />
      </td>
    </tr>
  );
}
