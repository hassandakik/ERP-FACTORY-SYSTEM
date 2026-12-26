import type { RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { Bucket, Realized, RealizedList, Valuation } from "./monetaryFxAccountingTypes";
import { monetaryFxText } from "@/i18n/catalog/monetary-fx";

function valuationSheet(valuation: Valuation): RowsExportSheet<Bucket> {
  return {
    name: monetaryFxText("monetary-fx.cashAndBankValuation"),
    rows: valuation.buckets,
    columns: [
      { header: monetaryFxText("monetary-fx.currency"), value: (b) => b.currency },
      {
        header: monetaryFxText("monetary-fx.nativeBalance"),
        value: (b) => b.nativeBalance,
        type: "money",
        currency: (b) => b.currency,
      },
      {
        header: monetaryFxText("monetary-fx.historicalUsd"),
        value: (b) => b.historicalUsdBasis,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: monetaryFxText("monetary-fx.datedUsdUnit"),
        value: (b) => b.rate?.rateBasePerUnit,
        type: "exchange-rate",
      },
      {
        header: monetaryFxText("monetary-fx.translatedUsd"),
        value: (b) => b.translatedUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: monetaryFxText("monetary-fx.unrealizedDifference"),
        value: (b) => b.unrealizedDifferenceUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: monetaryFxText("monetary-fx.evidence"),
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
    name: monetaryFxText("monetary-fx.realizedFx"),
    rows: realized.items,
    columns: [
      { header: monetaryFxText("monetary-fx.match"), value: (item) => `#${item.matchId}` },
      { header: monetaryFxText("monetary-fx.party"), value: (item) => `${item.domain} #${item.partyId}` },
      { header: monetaryFxText("monetary-fx.invoice"), value: (item) => item.chargeVoucher },
      { header: monetaryFxText("monetary-fx.settlement"), value: (item) => item.settlementVoucher },
      {
        header: monetaryFxText("monetary-fx.nativeMatched"),
        value: (item) => item.nativeMatchedAmount,
        type: "money",
        currency: (item) => item.nativeCurrency,
      },
      { header: monetaryFxText("monetary-fx.currency"), value: (item) => item.nativeCurrency },
      {
        header: monetaryFxText("monetary-fx.invoiceBasisUsd"),
        value: (item) => item.chargeHistoricalUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: monetaryFxText("monetary-fx.settlementBasisUsd"),
        value: (item) => item.settlementHistoricalUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      {
        header: monetaryFxText("monetary-fx.realizedFxUsd"),
        value: (item) => item.realizedGainUsd,
        type: "money",
        numberFormatOptions: { currencyCode: "USD" },
      },
      { header: monetaryFxText("monetary-fx.posting"), value: (item) => item.status },
      {
        header: monetaryFxText("monetary-fx.journal2"),
        value: (item) => (item.recognitionVoucherId ? `Journal #${item.recognitionVoucherId}` : null),
      },
      { header: monetaryFxText("monetary-fx.issue"), value: (item) => item.issue },
    ],
  };
}

export function buildExtraFxSheets(
  valuation: Valuation | undefined,
  realized: RealizedList | undefined
): RowsExportSheet<unknown>[] {
  return [...(valuation ? [valuationSheet(valuation)] : []), ...(realized ? [realizedSheet(realized)] : [])];
}
