// Extracted from ./FactoryProductionAccounting.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
        <CardTitle>Current stock at booked material cost (USD)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {(
            [
              ["Raw material", report.valuation.rawUsd],
              ["Work in progress", report.valuation.wipUsd],
              ["Finished bales", report.valuation.finishedUsd],
              ["Total Factory stock", report.valuation.totalUsd],
              ["Held Goods in Transit", report.valuation.goodsInTransitUsd],
              ["Reserved in unfinalized orders", report.valuation.reservedForOpenOrders.cost],
              ["Sold but not invoiced", report.valuation.soldNotInvoiced.cost],
              ["Unvalued stock records", String(report.valuation.unvalued.length)],
            ] as Array<[string, string]>
          ).map(([label, amount]) => (
            <div key={label}>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-lg font-semibold tabular-nums">{amount}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          These are the existing Factory costing values as of
          {" " + report.valuation.asOfDate}. They are never recalculated from selling prices.
        </p>
        {report.valuation.basis === "CURRENT_COSTING_NOT_HISTORICAL" && (
          <p className="text-sm text-destructive">
            Historical raw, mixed, and bale costs are not replayable from current rows. The valuation above is current
            costing, not the selected historic date.
          </p>
        )}
        <div className="overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">Control account</th>
                <th className="p-2 text-right">Posted GL (USD)</th>
                <th className="p-2 text-right">GL − cost difference</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(report.valuation.ledger).map(([code, item]) => (
                <tr key={code} className="border-b">
                  <td className="p-2">{code.replaceAll("_", " ")}</td>
                  <td className="p-2 text-right tabular-nums">{item.amount}</td>
                  <td className="p-2 text-right tabular-nums">{item.difference ?? "Not comparable"}</td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
        <p className="text-xs text-muted-foreground">
          Daily stock journal:{" "}
          {report.valuation.journal.id ? (
            <a className="underline" href={voucher(report.valuation.journal.id)}>
              {report.valuation.journal.number}
            </a>
          ) : (
            report.valuation.journal.number + " (not posted)"
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          Perpetual inventory cutover: {report.cutover?.effectiveFrom ?? "not applied"} · Posting gate:{" "}
          {report.postingReady ? "enabled" : "disabled"}. This page does not activate it.
        </p>
      </CardContent>
    </Card>
  );
}
