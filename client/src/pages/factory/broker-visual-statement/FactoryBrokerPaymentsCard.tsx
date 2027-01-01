import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryBrokerVisualStatement.tsx
import type React from "react";
import { CreditCard } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { fmtSigned, signedTotal } from "./useFactoryBrokerVisualStatementState";
import type { BrokerPayment } from "./useFactoryBrokerVisualStatementData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

const TYPE_LABEL: Record<string, string> = labelSet(
  {
    payment: "factory-suppliers.payment",
    fx_in: "factory-suppliers.fxIn",
    fx_out: "factory-suppliers.fxOut",
    voucher: "factory-suppliers.voucher",
  },
  factorySuppliersText
);
const TYPE_BADGE: Record<string, "outline" | "secondary" | "default" | "destructive"> = {
  payment: "secondary",
  fx_in: "default",
  fx_out: "outline",
  voucher: "outline",
};

const typeLabel = (type: string) => TYPE_LABEL[type] || type;
const orDash = (value: string | null | undefined) => value || "—";

/**
 * Broker payments and conversions rules over the complete statement window.
 * Amount, FX rate and USD are amounts and are never filter options; TOTAL PAID
 * and the balance summary keep the full statement, and each currency pool stays
 * separate.
 */
export const brokerPaymentColumns = defineLoadedTableColumns(
  ["date", "type", "supplier", "currency", "notes"] as const,
  labelSet(
    {
      date: "factory-suppliers.date",
      type: "factory-suppliers.type",
      supplier: "factory-suppliers.supplierDetails2",
      currency: "factory-suppliers.currency",
      notes: "factory-suppliers.notes",
    },
    factorySuppliersText
  ),
  { date: "date", type: "text", supplier: "text", currency: "text", notes: "text" },
  {
    date: (p: BrokerPayment) => (p.date ? String(p.date).slice(0, 10) : null),
    type: (p: BrokerPayment) => typeLabel(p.type),
    supplier: (p: BrokerPayment) => p.supplierName || null,
    currency: (p: BrokerPayment) => p.fromCurrency || null,
    notes: (p: BrokerPayment) => p.notes || null,
  }
);

function amountColor(p: BrokerPayment): string {
  if (p.fromAmount < 0 || p.usdAmount < 0) return "text-success-soft-foreground";
  return p.type === "fx_out" ? "text-warning-soft-foreground" : "";
}

function FilteredPaymentsNote({ shown, total, clear }: { shown: number; total: number; clear: () => void }) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
      data-testid="factory-broker-payments-filtered"
    >
      <span>{tNode("factory-suppliers.showingOfPaymentsTotal", { shown, total })}</span>
      <button type="button" className="underline" onClick={clear}>
        {t("factory-suppliers.clearColumnFilters")}
      </button>
    </div>
  );
}

function PaymentCurrencyTotals({ paymentTotals }: { paymentTotals: Record<string, number> }) {
  return (
    <>
      {Object.entries(paymentTotals)
        .filter(([, v]) => v !== 0)
        .map(([cc, v]) => (
          <span key={cc} className="block">
            {signedTotal(cc, v)}
          </span>
        ))}
    </>
  );
}

type HeaderCell = (field: (typeof brokerPaymentColumns.fields)[number]) => React.ReactNode;

const totalClass = "py-2 font-semibold text-xs bg-muted/60";

/** Text columns, each with its column-filter header. */
function detailColumns(
  head: HeaderCell,
  formatDisplayDate: (date: string) => string
): { leading: DataTableColumn<BrokerPayment>[]; notes: DataTableColumn<BrokerPayment> } {
  return {
    leading: [
      {
        id: "date",
        header: head("date"),
        label: factorySuppliersText("factory-suppliers.date"),
        phone: "title",
        className: "py-1.5 whitespace-nowrap text-muted-foreground text-xs",
        cell: (p) => (p.date ? formatDisplayDate(p.date) : "—"),
        footer: factorySuppliersText("factory-suppliers.totalPaid"),
        footerClassName: totalClass,
      },
      {
        id: "type",
        header: head("type"),
        label: factorySuppliersText("factory-suppliers.type"),
        className: "py-1.5 text-xs",
        cell: (p) => (
          <Badge variant={TYPE_BADGE[p.type] ?? "outline"} className="text-xs font-normal py-0">
            {typeLabel(p.type)}
          </Badge>
        ),
        footerClassName: totalClass,
      },
      {
        id: "supplier",
        header: head("supplier"),
        label: factorySuppliersText("factory-suppliers.supplierDetails2"),
        className: "py-1.5 max-w-[180px] truncate text-xs",
        cell: (p) => orDash(p.supplierName),
        footerClassName: totalClass,
      },
      {
        id: "currency",
        header: head("currency"),
        label: factorySuppliersText("factory-suppliers.currency"),
        className: "py-1.5 text-xs",
        cell: (p) => (
          <Badge variant="outline" className="font-mono text-xs py-0">
            {p.fromCurrency}
          </Badge>
        ),
        footerClassName: totalClass,
      },
    ],
    notes: {
      id: "notes",
      header: head("notes"),
      label: factorySuppliersText("factory-suppliers.notes"),
      className: "py-1.5 text-muted-foreground max-w-[160px] truncate text-xs",
      cell: (p) => orDash(p.notes),
      footerClassName: totalClass,
    },
  };
}

/** Amount columns; TOTAL PAID footers cover the full statement window, whatever the column rules. */
function amountColumns(
  payments: BrokerPayment[],
  paymentTotals: Record<string, number>
): DataTableColumn<BrokerPayment>[] {
  return [
    {
      id: "amount",
      header: factorySuppliersText("factory-suppliers.amount2"),
      numeric: true,
      className: (p) => `py-1.5 tabular-nums font-medium text-xs ${amountColor(p)}`,
      cell: (p) => (
        <>{p.fromCurrency === "USD" ? fmtSigned(p.fromAmount) : signedTotal(p.fromCurrency, p.fromAmount)}</>
      ),
      footer: <PaymentCurrencyTotals paymentTotals={paymentTotals} />,
      footerClassName: `${totalClass} tabular-nums`,
    },
    {
      id: "fxRate",
      header: factorySuppliersText("factory-suppliers.fxRate"),
      numeric: true,
      className: "py-1.5 tabular-nums text-muted-foreground text-xs",
      cell: (p) => (p.fxRate ? p.fxRate.toFixed(4) : "—"),
      footerClassName: totalClass,
    },
    {
      id: "usd",
      header: factorySuppliersText("factory-suppliers.usd2"),
      numeric: true,
      className: (p) => `py-1.5 tabular-nums font-semibold text-xs ${amountColor(p)}`,
      cell: (p) => fmtSigned(p.usdAmount),
      footer: fmtSigned(payments.reduce((s: number, p) => s + p.usdAmount, 0)),
      footerClassName: `${totalClass} tabular-nums font-bold`,
    },
  ];
}

/** Columns over the visible rows, in display order. */
function paymentTableColumns({
  head,
  payments,
  paymentTotals,
  formatDisplayDate,
}: {
  head: HeaderCell;
  payments: BrokerPayment[];
  paymentTotals: Record<string, number>;
  formatDisplayDate: (date: string) => string;
}): DataTableColumn<BrokerPayment>[] {
  const detail = detailColumns(head, formatDisplayDate);
  return [...detail.leading, ...amountColumns(payments, paymentTotals), detail.notes];
}

export function FactoryBrokerPaymentsCard({
  payments,
  paymentTotals,
  formatDisplayDate,
  filterScope,
}: {
  payments: BrokerPayment[];
  paymentTotals: Record<string, number>;
  formatDisplayDate: (date: string) => string;
  /** Broker and statement window; a change starts with no rules. */
  filterScope: string;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const headers = useLoadedTableColumnMenus(payments, brokerPaymentColumns, filterScope, "factory-broker-payments");
  const head = (field: (typeof brokerPaymentColumns.fields)[number]) => headers.render(field, "desktop");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <CreditCard className="h-4 w-4" />
          {t("factory-suppliers.paymentsConversions")}
          <Badge variant="secondary" className="ms-1">
            {payments.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 overflow-x-auto">
        {headers.active && (
          <FilteredPaymentsNote shown={headers.filteredRows.length} total={payments.length} clear={headers.clear} />
        )}
        <PhoneFilterRow
          className="mb-3 md:hidden print:hidden"
          aria-label={t("factory-suppliers.brokerPaymentColumnFilters")}
        >
          {brokerPaymentColumns.fields.map((field) => headers.render(field, "mobile"))}
        </PhoneFilterRow>
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("factory-suppliers.noPaymentsRecorded")}</p>
        ) : (
          <DataTable
            columns={paymentTableColumns({ head, payments, paymentTotals, formatDisplayDate })}
            rows={headers.filteredRows}
            rowKey={(p) => p.id}
            rowProps={(p) => ({ "data-testid": `row-payment-${p.id}` })}
            mobileLayout="cards"
            density="compact"
            aria-label={t("factory-suppliers.paymentsAndConversions")}
          />
        )}
      </CardContent>
    </Card>
  );
}
