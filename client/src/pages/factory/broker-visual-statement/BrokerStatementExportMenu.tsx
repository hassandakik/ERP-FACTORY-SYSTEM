import { labelSet } from "@/i18n/labelSet";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import {
  signedTotal,
  useFactoryBrokerVisualStatementState,
  type BrokerContainer,
  type BrokerPayment,
} from "./useFactoryBrokerVisualStatementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

const PAYMENT_TYPE_LABELS: Record<string, string> = labelSet(
  {
    payment: "factory-suppliers.payment",
    fx_in: "factory-suppliers.fxIn",
    fx_out: "factory-suppliers.fxOut",
    voucher: "factory-suppliers.voucher",
  },
  factorySuppliersText
);

/** Per-container grand total by currency. */
export function containerGrandTotal(c: BrokerContainer): Partial<Record<string, number>> {
  const out: Record<string, number> = {};
  const add = (cc: string, amt: number) => {
    out[cc] = (out[cc] || 0) + amt;
  };
  if (c.goodsAmount) add(c.goodsCurrency, c.goodsAmount);
  if (c.freightAmount) add(c.freightCurrency, c.freightAmount);
  if (c.commissionAmount) add(c.commissionCurrency, c.commissionAmount);
  return out;
}

type BrokerStatementExportMenuProps = Pick<
  ReturnType<typeof useFactoryBrokerVisualStatementState>,
  "allCurrencies" | "containerTotals" | "formatDisplayDate" | "from" | "paymentTotals" | "statement" | "to"
>;

/** Excel export of the containers table and the payments table, as the statement shows them. */
function grandTotal(total: { goods: number; freight: number; commission: number } | undefined) {
  const grand = total ? total.goods + total.freight + total.commission : 0;
  return grand > 0 ? grand : null;
}

/** Per-currency totals as the page shows them (text, several currencies). */
function paidPerCurrency(paymentTotals: Record<string, number>) {
  return Object.entries(paymentTotals)
    .filter(([, v]) => v !== 0)
    .map(([cc, v]) => signedTotal(cc, v))
    .join(" / ");
}

export function BrokerStatementExportMenu({
  allCurrencies,
  containerTotals,
  formatDisplayDate,
  from,
  paymentTotals,
  statement,
  to,
}: BrokerStatementExportMenuProps) {
  const { t: mt } = useModuleTranslation(factorySuppliersCatalog);
  if (!statement) return null;
  return (
    <RowsExportMenu
      title={mt("factory-suppliers.brokerStatement")}
      period={{ from, to }}
      filters={
        statement.broker?.name ? [{ label: mt("factory-suppliers.broker"), value: statement.broker.name }] : undefined
      }
      sheetName={mt("factory-suppliers.containers2")}
      rows={statement.containers ?? []}
      columns={[
        { header: mt("factory-suppliers.supplier"), value: (c) => c.supplierName },
        { header: mt("factory-suppliers.container"), value: (c) => c.containerNumber },
        {
          header: mt("factory-suppliers.date"),
          value: (c) => (c.arrivalDate ? formatDisplayDate(c.arrivalDate) : null),
        },
        {
          header: mt("factory-suppliers.unitPrice"),
          value: (c) => (c.ratePerKg > 0 ? c.ratePerKg : null),
          type: "number",
        },
        { header: mt("factory-suppliers.weightKg"), value: (c) => c.weight || null, type: "number" },
        ...allCurrencies.map((cc) => ({
          header: mt("factory-suppliers.goods", { cc: String(cc) }),
          value: (c: BrokerContainer) => (c.goodsCurrency === cc && c.goodsAmount > 0 ? c.goodsAmount : null),
          type: "number" as const,
        })),
        ...allCurrencies.map((cc) => ({
          header: mt("factory-suppliers.freight", { cc: String(cc) }),
          value: (c: BrokerContainer) => (c.freightCurrency === cc && c.freightAmount > 0 ? c.freightAmount : null),
          type: "number" as const,
        })),
        ...allCurrencies.map((cc) => ({
          header: mt("factory-suppliers.comm", { cc: String(cc) }),
          value: (c: BrokerContainer) =>
            c.commissionCurrency === cc && c.commissionAmount > 0 ? c.commissionAmount : null,
          type: "number" as const,
        })),
        ...allCurrencies.map((cc) => ({
          header: mt("factory-suppliers.total2", { cc: String(cc) }),
          value: (c: BrokerContainer) => containerGrandTotal(c)[cc] || null,
          type: "number" as const,
        })),
      ]}
      footer={[
        factorySuppliersText("factory-suppliers.totalContainers2", { count: statement.containers?.length ?? 0 }),
        null,
        null,
        null,
        null,
        ...allCurrencies.map((cc) => containerTotals[cc]?.goods || null),
        ...allCurrencies.map((cc) => containerTotals[cc]?.freight || null),
        ...allCurrencies.map((cc) => containerTotals[cc]?.commission || null),
        ...allCurrencies.map((cc) => grandTotal(containerTotals[cc])),
      ]}
      extraSheets={[
        {
          name: "Payments",
          rows: statement.payments ?? [],
          columns: [
            { header: mt("factory-suppliers.date"), value: (p) => (p.date ? formatDisplayDate(p.date) : null) },
            { header: mt("factory-suppliers.type"), value: (p) => PAYMENT_TYPE_LABELS[p.type] || p.type },
            { header: mt("factory-suppliers.supplierDetails2"), value: (p) => p.supplierName },
            { header: mt("factory-suppliers.currency"), value: (p) => p.fromCurrency },
            { header: mt("factory-suppliers.amount2"), value: (p) => p.fromAmount || null, type: "number" },
            {
              header: mt("factory-suppliers.fxRate"),
              value: (p) => (p.fxRate ? Number(p.fxRate.toFixed(4)) : null),
              type: "number",
            },
            { header: mt("factory-suppliers.usd2"), value: (p) => p.usdAmount || null, type: "number" },
            { header: mt("factory-suppliers.notes"), value: (p) => p.notes },
          ],
          footer: [
            factorySuppliersText("factory-suppliers.totalPaid"),
            null,
            null,
            paidPerCurrency(paymentTotals),
            null,
            null,
            (statement.payments ?? []).reduce((sum: number, p) => sum + p.usdAmount, 0),
            null,
          ],
        } satisfies RowsExportSheet<BrokerPayment>,
      ]}
      resource="factory.accounting"
      data-testid="button-export-broker-statement"
    />
  );
}
