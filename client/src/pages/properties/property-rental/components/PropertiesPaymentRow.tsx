import { monthShortName } from "@/lib/format/dates";
// Extracted from ./PropertiesPaymentsPremium.tsx
import { AlertTriangle, CalendarDays, Ellipsis, Trash2 } from "lucide-react";
import {
  rentalPaymentDateLabel,
  mayOfferRentalPaymentDelete,
} from "@/pages/properties/config/rentalPaymentPresentation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MoneyAmount } from "@/components/MoneyAmount";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cashCents } from "../paymentsReceiptMath";
import { type Props } from "./PropertiesPaymentsPremiumModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

type PaymentRow = Props["payments"][number];
type DeletePayment = NonNullable<Props["onDelete"]>;

function CashReceivedCell({ p }: { p: PaymentRow }) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <td data-label="Cash Received" className="properties-payments-right">
      {cashCents(p) !== 0 ? (
        <span className="properties-payments-cash">
          {p.currency?.trim() ? (
            <MoneyAmount amount={cashCents(p) / 100} currency={p.currency} />
          ) : (
            <span title={t("property-rental.recordedCurrencyNotVerified")}>
              {tNode("property-rental.currencyUnverified", { value: (cashCents(p) / 100).toFixed(2) })}
            </span>
          )}
        </span>
      ) : (
        <span className="properties-payments-empty">—</span>
      )}
    </td>
  );
}

function PaymentActionsMenu({ p, onDelete }: { p: PaymentRow; onDelete: DeletePayment }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const readOnly = !mayOfferRentalPaymentDelete(p.sourceModule, p.readOnly, "PROPERTIES");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="properties-payments-row-menu"
          aria-label={t("property-rental.actionsForPayment", { id: String(p.id) })}
          data-testid={`button-payment-menu-${p.id}`}
        >
          <Ellipsis className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={readOnly}
          onSelect={() => onDelete(p)}
          className="text-destructive focus:text-destructive"
          data-testid={`button-delete-payment-${p.id}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {readOnly ? t("property-rental.readOnlyRecord") : t("property-rental.deletePayment")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PropertiesPaymentRow({ p, onDelete }: { p: PaymentRow; onDelete?: DeletePayment }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <tr data-testid={`row-payment-${p.id}`}>
      <td data-label="Date">
        <span className="properties-payments-date">
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          {rentalPaymentDateLabel(p.paymentDate)}
        </span>
      </td>
      <td data-label="Client / Tenant" className="properties-payments-tenant">
        {p.tenantName ?? "—"}
      </td>
      <td data-label="Unit">
        <span className="properties-payments-unit">{p.unitNumber ?? "—"}</span>
        {p.locationGroup && <span className="properties-payments-location">{p.locationGroup}</span>}
      </td>
      <CashReceivedCell p={p} />
      <td data-label="For Month">
        <span className="properties-payments-month">
          {monthShortName(p.forMonth)} {p.forYear}
        </span>
      </td>
      <td data-label="Notes" className="properties-payments-notes">
        {p.sourceModule === "ERP" && (
          <Badge variant="outline" className="me-1 text-[11px]">
            {t("property-rental.erpSource")}
          </Badge>
        )}
        {p.readOnly && (
          <Badge variant="outline" className="me-1 text-[11px]">
            {t("property-rental.voucherOnlyGuaranteeReceipt")}
          </Badge>
        )}
        {p.notes || (!p.readOnly ? "—" : "")}
      </td>
      <td data-label="Daybook">
        {p.voucherId ? (
          <span className="properties-payments-voucher">#{p.voucherId}</span>
        ) : (
          <span className="properties-payments-no-entry" title={t("property-rental.noAccountingEntry")}>
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("property-rental.noEntry")}
          </span>
        )}
      </td>
      <td data-label="Action">{onDelete && <PaymentActionsMenu p={p} onDelete={onDelete} />}</td>
    </tr>
  );
}
