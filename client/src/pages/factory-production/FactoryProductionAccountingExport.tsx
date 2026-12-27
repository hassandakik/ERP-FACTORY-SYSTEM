import { codeLabel } from "@/components/CodeLabel";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import { severityLabel } from "./FactoryProductionSourceReviewCard";
import { type Invoice, type Container, type Audit } from "./FactoryProductionStockCostCard";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

interface FactoryProductionAccountingExportProps {
  date: string;
  show: "all" | "critical" | "review";
  report: Audit;
  section: "invoices" | "containers";
  invoices: Invoice[];
  containers: Container[];
}

function invoicesSheet(invoices: Invoice[]): RowsExportSheet<Invoice> {
  return {
    name: factoryBooksText("factory-books.customerOrderInvoices"),
    rows: invoices,
    columns: [
      { header: factoryBooksText("factory-books.order"), value: (row) => `#${row.orderId}` },
      {
        header: factoryBooksText("factory-books.invoiceContainer"),
        value: (row) => row.invoiceNumber || row.containerNumber,
      },
      { header: factoryBooksText("factory-books.status"), value: (row) => row.status },
      { header: factoryBooksText("factory-books.date"), value: (row) => row.invoiceDate },
      {
        header: factoryBooksText("factory-books.invoiceAmount"),
        value: (row) => row.grandTotal,
        type: "number",
      },
      {
        header: factoryBooksText("factory-books.invoiceNet2"),
        value: (row) => (row.status === "FINALIZED" ? row.expectedReceivableNative : null),
        type: "number",
      },
      {
        header: factoryBooksText("factory-books.baleCostUsd"),
        value: (row) => row.costOfBalesUsd,
        type: "number",
      },
      { header: factoryBooksText("factory-books.bales2"), value: (row) => row.bales, type: "number" },
      {
        header: factoryBooksText("factory-books.voucher"),
        value: (row) =>
          row.postedVoucherId ? `#${row.postedVoucherId}` : factoryBooksText("factory-books.noGlInvoice"),
      },
      { header: factoryBooksText("factory-books.audit"), value: (row) => severityLabel(row.severity) },
      { header: factoryBooksText("factory-books.issues"), value: (row) => row.issues.join("; ") },
    ],
  };
}

function containersSheet(containers: Container[]): RowsExportSheet<Container> {
  return {
    name: factoryBooksText("factory-books.supplierContainers"),
    rows: containers,
    columns: [
      { header: factoryBooksText("factory-books.container2"), value: (c) => c.number },
      { header: factoryBooksText("factory-books.status"), value: (c) => c.status },
      { header: factoryBooksText("factory-books.nativeFx"), value: (c) => c.currency },
      {
        header: factoryBooksText("factory-books.rate"),
        value: (c) =>
          c.rateConfirmed
            ? factoryBooksText("factory-books.rateConfirmed")
            : factoryBooksText("factory-books.unconfirmed"),
      },
      { header: factoryBooksText("factory-books.receivedKg"), value: (c) => c.receiptKg, type: "number" },
      { header: factoryBooksText("factory-books.rawKg"), value: (c) => c.rawReceivedKg, type: "number" },
      {
        header: factoryBooksText("factory-books.receiptUsd"),
        value: (c) => c.receiptsUsd ?? factoryBooksText("factory-books.unverified"),
      },
      {
        header: factoryBooksText("factory-books.rawRemainingUsd"),
        value: (c) => c.rawRemainingUsd ?? factoryBooksText("factory-books.unverified"),
      },
      { header: factoryBooksText("factory-books.audit"), value: (c) => severityLabel(c.severity) },
      { header: factoryBooksText("factory-books.issues"), value: (c) => c.issues.join("; ") },
    ],
  };
}

export function FactoryProductionAccountingExport({
  date,
  show,
  report,
  section,
  invoices,
  containers,
}: FactoryProductionAccountingExportProps) {
  return (
    <RowsExportMenu
      title={factoryBooksText("factory-books.factoryProductionAccounting")}
      period={{ to: date }}
      filters={[
        {
          label: factoryBooksText("factory-books.reviewStatus"),
          value: show === "all" ? factoryBooksText("factory-books.all") : severityLabel(show),
        },
      ]}
      sheetName={factoryBooksText("factory-books.controlAccounts")}
      rows={Object.entries(report.valuation.ledger)}
      columns={[
        { header: factoryBooksText("factory-books.controlAccount"), value: ([code]) => codeLabel(code) },
        { header: factoryBooksText("factory-books.postedGlUsd"), value: ([, item]) => item.amount, type: "number" },
        {
          header: factoryBooksText("factory-books.glCostDifference"),
          value: ([, item]) => item.difference ?? factoryBooksText("factory-books.notComparable"),
        },
      ]}
      extraSheets={[section === "invoices" ? invoicesSheet(invoices) : containersSheet(containers)]}
      resource="erp.accounts"
      data-testid="button-export-factory-production-accounting"
    />
  );
}
