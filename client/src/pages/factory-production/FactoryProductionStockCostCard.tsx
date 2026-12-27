// Extracted from ./FactoryProductionAccounting.tsx
import { CodeLabel } from "@/components/CodeLabel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

export type Severity = "clear" | "review" | "critical" | "expected";

export type Container = {
  id: number;
  number: string;
  status: string;
  currency: string;
  rateConfirmed: boolean;
  receiptCount: number;
  receiptKg: string;
  receiptsUsd: string | null;
  rawReceivedKg: string;
  rawUsedKg: string;
  rawRemainingUsd: string | null;
  originalReceivedKg: string | null;
  declaredKg: string | null;
  firstReceiptDate: string | null;
  lastReceiptDate: string | null;
  issues: string[];
  severity: Severity;
};

export type Invoice = {
  orderId: number;
  invoiceNumber: string | null;
  containerNumber: string | null;
  status: string;
  invoiceDate: string;
  grandTotal: string;
  customerId: number;
  postedVoucherId: number | null;
  postedVoucherDate: string | null;
  expectedReceivableNative: string | null;
  postedReceivableNative: string | null;
  postedReceivableUsd: string | null;
  costOfBalesUsd: string;
  postedCogsUsd: string | null;
  postedFinishedGoodsCreditUsd: string | null;
  bales: number;
  issues: string[];
  severity: Severity;
};

export type Audit = {
  companyId: number;
  asOfDate: string;
  reportCurrency: string;
  postingReady: boolean;
  cutover: { effectiveFrom: string; openingVoucherId: number | null } | null;
  supplierPartner: boolean;
  valuation: {
    basis: "CURRENT_COSTING" | "CURRENT_COSTING_NOT_HISTORICAL";
    asOfDate: string;
    rawUsd: string;
    wipUsd: string;
    finishedUsd: string;
    totalUsd: string;
    goodsInTransitUsd: string;
    reservedForOpenOrders: { bales: number; cost: string };
    soldNotInvoiced: { bales: number; cost: string };
    unvalued: Array<{ source: string; id: number; reason: string }>;
    ledger: Record<string, { amount: string; difference: string | null }>;
    journal: { number: string; id: number | null; date: string | null };
  };
  containers: Container[];
  invoices: Invoice[];
  summary: {
    containers: number;
    invoices: number;
    unfinalized: number;
    missingFinalizedInvoices: number;
    prematureCustomerPostings: number;
    unverifiedContainerCosts: number;
    unvaluedStock: number;
    critical: number;
    review: number;
    truncated: boolean;
  };
  warnings: string[];
  policy: {
    draftAndVerifiedOrders: string;
    invoiceDate: string;
    freight: string;
    costValuation: string;
    productionVariance: string;
    factoryReceipts: string;
    transfers: string;
    cutover: string;
    historical: string;
  };
};

export function FactoryProductionStockCostCard({
  report,
  voucher,
}: {
  report: Audit;
  voucher: (id: number) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{factoryBooksText("factory-books.currentStockAtBookedMaterial")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(
            [
              [factoryBooksText("factory-books.rawMaterial"), report.valuation.rawUsd],
              [factoryBooksText("factory-books.workInProgress"), report.valuation.wipUsd],
              [factoryBooksText("factory-books.finishedBales"), report.valuation.finishedUsd],
              [factoryBooksText("factory-books.totalFactoryStock"), report.valuation.totalUsd],
              [factoryBooksText("factory-books.heldGoodsInTransit"), report.valuation.goodsInTransitUsd],
              [
                factoryBooksText("factory-books.reservedInUnfinalizedOrders"),
                report.valuation.reservedForOpenOrders.cost,
              ],
              [factoryBooksText("factory-books.soldButNotInvoiced"), report.valuation.soldNotInvoiced.cost],
              [factoryBooksText("factory-books.unvaluedStockRecords"), String(report.valuation.unvalued.length)],
            ] as Array<[string, string]>
          ).map(([label, amount]) => (
            <div key={label}>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-lg font-semibold tabular-nums">{amount}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {factoryBooksText("factory-books.theseAreTheExistingFactory", { date: report.valuation.asOfDate })}
        </p>
        {report.valuation.basis === "CURRENT_COSTING_NOT_HISTORICAL" && (
          <p className="text-sm text-destructive">{factoryBooksText("factory-books.historicalRawMixedAndBale")}</p>
        )}
        <div className="overflow-x-auto">
          <MobileCardsTableTable report={report} />
        </div>
        <p className="text-xs text-muted-foreground">
          {factoryBooksText("factory-books.dailyStockJournal")}{" "}
          {report.valuation.journal.id ? (
            <a className="underline" href={voucher(report.valuation.journal.id)}>
              {report.valuation.journal.number}
            </a>
          ) : (
            factoryBooksText("factory-books.notPosted", { number: report.valuation.journal.number })
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {factoryBooksText("factory-books.perpetualInventoryCutoverPostingGate", {
            date: report.cutover?.effectiveFrom ?? factoryBooksText("factory-books.notApplied"),
            gate: report.postingReady
              ? factoryBooksText("factory-books.enabled")
              : factoryBooksText("factory-books.disabled"),
          })}
        </p>
      </CardContent>
    </Card>
  );
}

function MobileCardsTableTable({ report }: { report: Audit }) {
  return (
    <MobileCardsTable className="w-full text-sm">
      <thead>
        <tr className="border-b text-start">
          <th className="p-2">{factoryBooksText("factory-books.controlAccount")}</th>
          <th className="p-2 text-end">{factoryBooksText("factory-books.postedGlUsd")}</th>
          <th className="p-2 text-end">{factoryBooksText("factory-books.glCostDifference")}</th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(report.valuation.ledger).map(([code, item]) => (
          <tr key={code} className="border-b">
            <td className="p-2">
              <CodeLabel code={code} />
            </td>
            <td className="p-2 text-end tabular-nums">{item.amount}</td>
            <td className="p-2 text-end tabular-nums">
              {item.difference ?? factoryBooksText("factory-books.notComparable")}
            </td>
          </tr>
        ))}
      </tbody>
    </MobileCardsTable>
  );
}
