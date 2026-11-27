import type { RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { Bucket, Realized, RealizedList, Valuation } from "./monetaryFxAccountingTypes";

function valuationSheet(valuation: Valuation): RowsExportSheet<Bucket> {
  return {
    name: "Cash and bank valuation",
    rows: valuation.buckets,
    columns: [
      { header: "Currency", value: (b) => b.currency },
      {
        header: "Native balance",
        value: (b) => b.nativeBalance,
        type: "money",
        currency: (b) => b.currency,
      },
      {
        header: "Historical USD",
        value: (b) => b.historicalUsdBasis,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      { header: "Dated USD / unit", value: (b) => b.rate?.rateBasePerUnit, type: "exchange-rate" },
      {
        header: "Translated USD",
        value: (b) => b.translatedUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: "Unrealized difference",
        value: (b) => b.unrealizedDifferenceUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: "Evidence",
        value: (b) =>
          [b.rate ? `${b.rate.source} · effective ${b.rate.effectiveDate}` : "", ...b.issues]
            .filter(Boolean)
            .join("; "),
      },
    ],
  };
}

function realizedSheet(realized: RealizedList): RowsExportSheet<Realized> {
  return {
    name: "Realized FX",
    rows: realized.items,
    columns: [
      { header: "Match", value: (item) => `#${item.matchId}` },
      { header: "Party", value: (item) => `${item.domain} #${item.partyId}` },
      { header: "Invoice", value: (item) => item.chargeVoucher },
      { header: "Settlement", value: (item) => item.settlementVoucher },
      {
        header: "Native matched",
        value: (item) => item.nativeMatchedAmount,
        type: "money",
        currency: (item) => item.nativeCurrency,
      },
      { header: "Currency", value: (item) => item.nativeCurrency },
      {
        header: "Invoice basis USD",
        value: (item) => item.chargeHistoricalUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: "Settlement basis USD",
        value: (item) => item.settlementHistoricalUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: "Realized FX USD",
        value: (item) => item.realizedGainUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      { header: "Posting", value: (item) => item.status },
      {
        header: "Journal",
        value: (item) => (item.recognitionVoucherId ? `Journal #${item.recognitionVoucherId}` : null),
      },
      { header: "Issue", value: (item) => item.issue },
    ],
  };
}

export function buildExtraFxSheets(
  valuation: Valuation | undefined,
  realized: RealizedList | undefined
): RowsExportSheet<unknown>[] {
  return [...(valuation ? [valuationSheet(valuation)] : []), ...(realized ? [realizedSheet(realized)] : [])];
}
