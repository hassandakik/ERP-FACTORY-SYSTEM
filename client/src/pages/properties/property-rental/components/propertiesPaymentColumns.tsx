import { monthShortName } from "@/lib/format/dates";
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
import type { PropertiesMessageKey } from "@/i18n/catalog/properties";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";
import type { DataTableColumnInput } from "@/components/ui/data-table-model";

type PaymentRow = Props["payments"][number];
type DeletePayment = NonNullable<Props["onDelete"]>;

function CashReceivedCell({ p }: { p: PaymentRow }) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  if (cashCents(p) === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <Badge variant="success" className="whitespace-nowrap text-sm">
      {p.currency?.trim() ? (
        <MoneyAmount amount={cashCents(p) / 100} currency={p.currency} />
      ) : (
        <span title={t("property-rental.recordedCurrencyNotVerified")}>
          {tNode("property-rental.currencyUnverified", { value: (cashCents(p) / 100).toFixed(2) })}
        </span>
      )}
    </Badge>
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

function UnitCell({ p }: { p: PaymentRow }) {
  return (
    <>
      <Badge>{p.unitNumber ?? "—"}</Badge>
      {p.locationGroup && <span className="mt-1 block text-xs text-muted-foreground">{p.locationGroup}</span>}
    </>
  );
}

function NotesCell({ p }: { p: PaymentRow }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <span className="text-muted-foreground">
      {p.sourceModule === "ERP" && (
        <Badge variant="outline" className="me-1">
          {t("property-rental.erpSource")}
        </Badge>
      )}
      {p.readOnly && (
        <Badge variant="outline" className="me-1">
          {t("property-rental.voucherOnlyGuaranteeReceipt")}
        </Badge>
      )}
      {p.notes || (!p.readOnly ? "—" : "")}
    </span>
  );
}

function VoucherCell({ p }: { p: PaymentRow }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  if (p.voucherId) return <Badge variant="muted">#{p.voucherId}</Badge>;
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap text-warning-soft-foreground"
      title={t("property-rental.noAccountingEntry")}
    >
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      {t("property-rental.noEntry")}
    </span>
  );
}

/** Columns of the Properties Payments Log table and its phone cards. */
export function propertiesPaymentColumns(
  t: (key: PropertiesMessageKey) => string,
  onDelete?: DeletePayment
): DataTableColumnInput<PaymentRow>[] {
  return [
    {
      id: "date",
      header: t("properties.date"),
      phone: "subtitle",
      cell: (p) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {rentalPaymentDateLabel(p.paymentDate)}
        </span>
      ),
    },
    {
      id: "tenant",
      header: t("properties.clientTenant"),
      phone: "title",
      className: "font-semibold",
      cell: (p) => p.tenantName ?? "—",
    },
    { id: "unit", header: t("properties.unit"), cell: (p) => <UnitCell p={p} /> },
    {
      id: "cash",
      header: t("properties.cashReceived"),
      numeric: true,
      cell: (p) => <CashReceivedCell p={p} />,
    },
    {
      id: "month",
      header: t("properties.forMonth"),
      className: "whitespace-nowrap",
      cell: (p) => `${monthShortName(p.forMonth)} ${p.forYear}`,
    },
    {
      id: "notes",
      header: t("properties.notes"),
      phone: "wide",
      className: "max-w-xs",
      cell: (p) => <NotesCell p={p} />,
    },
    { id: "voucher", header: t("properties.daybook"), cell: (p) => <VoucherCell p={p} /> },
    onDelete && {
      id: "actions",
      header: <span className="sr-only">{t("properties.actions")}</span>,
      phone: "actions",
      align: "end",
      cell: (p) => <PaymentActionsMenu p={p} onDelete={onDelete} />,
    },
  ];
}
