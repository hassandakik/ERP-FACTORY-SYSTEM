// Bales, weight, remaining, extras and total of the invoices table (./invoiceColumns.tsx).
import type { ReactNode } from "react";
import { formatNumber } from "@/lib/format/numbers";
import { formatUsd } from "@/lib/moneyDisplay";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import {
  computeGroupTotals,
  getLoadedBalesColorClass,
  getOverloadedBales,
  getRemainingBales,
  invoiceExtrasTotal,
  type CustomerGroupTotals,
} from "./invoiceCalculations";
import { fmtKg, type InvoiceColumnKey } from "./InvoiceOrderRowParts";
import type { CustomerOrder } from "./types";
import type { InvoiceTableRow, InvoiceColumn, InvoiceColumnContext } from "./invoiceColumns";

const none = <span className="text-muted-foreground/40">—</span>;

/** A figure shown for one order and added up for a customer's group. */
function figureColumn({
  id,
  header,
  testId,
  className,
  order,
  group,
}: {
  id: InvoiceColumnKey;
  header: ReactNode;
  testId: string;
  className: (row: InvoiceTableRow) => string;
  order: (order: CustomerOrder) => ReactNode;
  group: (orders: CustomerOrder[], totals: CustomerGroupTotals) => ReactNode;
}): InvoiceColumn {
  return {
    id,
    header,
    numeric: true,
    className,
    cellProps: (row) => (row.kind === "order" ? { "data-testid": `${testId}-${row.order.id}` } : {}),
    cell: (row) =>
      row.kind === "order" ? order(row.order) : group(row.group.orders, computeGroupTotals(row.group.orders)),
  };
}

const forOrder = (base: string, orderOnly: string) => (row: InvoiceTableRow) =>
  row.kind === "order" ? `${base} ${orderOnly}` : base;

export function progressColumns({ t }: InvoiceColumnContext): InvoiceColumn[] {
  return [
    figureColumn({
      id: "bales",
      header: uiLabel("bales"),
      testId: "text-total-bales",
      className: () => "font-mono text-sm font-semibold",
      order: (order) => (
        <span className={getLoadedBalesColorClass(order.totalQtyBales ?? 0)}>{order.totalQtyBales ?? "-"}</span>
      ),
      group: (_orders, { totalBales }) => <span className={getLoadedBalesColorClass(totalBales)}>{totalBales}</span>,
    }),
    figureColumn({
      id: "weight",
      header: t("factory-sales.weight"),
      testId: "text-weight",
      className: () => "font-mono text-sm",
      order: (order) => fmtKg(order.totalWeightKg),
      group: (_orders, totals) => fmtKg(totals.totalWeightKg),
    }),
    figureColumn({
      id: "remaining",
      header: t("factory-sales.remaining2"),
      testId: "text-remaining",
      className: forOrder("font-mono", "font-medium"),
      order: (order) =>
        parseFloat(order.proformaExpectedBales || "0") <= 0 ? (
          none
        ) : (
          <RemainingBales remaining={getRemainingBales(order)} overloaded={getOverloadedBales(order)} t={t} />
        ),
      group: (_orders, totals) => (
        <RemainingBales remaining={totals.totalRemaining} overloaded={totals.totalOverloaded} t={t} />
      ),
    }),
  ];
}

function RemainingBales({
  remaining,
  overloaded,
  t,
}: {
  remaining: number;
  overloaded: number;
  t: InvoiceColumnContext["t"];
}) {
  if (remaining > 0) return <span className="text-destructive-soft-foreground">{remaining}</span>;
  if (overloaded > 0) return <span className="text-warning-soft-foreground">+{overloaded}</span>;
  return <span className="text-success-soft-foreground">{t("factory-sales.done")}</span>;
}

function OrderExtras({ order }: { order: CustomerOrder }) {
  const extras = invoiceExtrasTotal([order]);
  if (extras === 0) return none;
  return (
    <div className="flex flex-col items-end gap-0.5">
      <strong>{formatUsd(extras, 0, 2)}</strong>
      {[
        ["trips", order.tripChargesTotal],
        ["freight", order.freightAmount],
        ["other", order.otherChargesTotal],
      ].map(([label, amount]) => {
        if (Number(amount))
          return (
            <span key={label} className="text-muted-foreground text-xs whitespace-nowrap">
              {formatUsd(Number(amount), 0, 2)} {label}
            </span>
          );
        return null;
      })}
    </div>
  );
}

export function totalColumns({ t }: InvoiceColumnContext): InvoiceColumn[] {
  return [
    figureColumn({
      id: "extras",
      header: t("factory-sales.extras"),
      testId: "text-extras",
      className: forOrder("font-mono", "text-sm"),
      order: (order) => <OrderExtras order={order} />,
      group: (orders) => {
        const extras = invoiceExtrasTotal(orders);
        return extras ? formatNumber(extras, { maximumFractionDigits: 2 }) : "—";
      },
    }),
    figureColumn({
      id: "total",
      header: uiLabel("total"),
      testId: "text-grand-total",
      className: forOrder("font-mono", "font-semibold"),
      order: (order) => formatUsd(parseFloat(order.grandTotal || "0"), 0, 2),
      group: (_orders, totals) => formatUsd(totals.totalAmount, 0, 2),
    }),
  ];
}
