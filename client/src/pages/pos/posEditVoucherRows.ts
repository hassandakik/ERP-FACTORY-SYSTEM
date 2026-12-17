import Decimal from "decimal.js";
import { resolvePostedZmwUnitPrices } from "@shared/posZmwMoney";
import { resolvePostedCfaUnitPrices } from "@shared/posCfaMoney";
import { posDisplayLineAmount } from "./utils/posCalculations";
import type { PosEditSalesItem, PosEditVoucher, SaleRow } from "./pos-components/posTypes";

type EditView = { display?: string; quote?: number | null };
type LocalPrices = ReturnType<typeof resolvePostedZmwUnitPrices>;

/** Preserve the original native prices; never reconstruct them at today's exchange rate. */
function readPostedLocalPrices(voucher: PosEditVoucher, items: PosEditSalesItem[]) {
  const localCurrency = voucher.currency === "ZMW" || voucher.currency === "CFA" ? voucher.currency : null;
  const lockedRate = localCurrency ? Number(voucher.exchangeRate) : 0;
  let localPrices: LocalPrices | null = null;
  if (lockedRate > 0) {
    const postedLocal =
      voucher.nativeZmwTotal ??
      voucher.entries?.find(
        (entry) => entry.transactionCurrency === localCurrency && Number(entry.transactionDebitAmount) > 0
      )?.transactionDebitAmount;
    try {
      const resolve = localCurrency === "CFA" ? resolvePostedCfaUnitPrices : resolvePostedZmwUnitPrices;
      localPrices = resolve(
        items.map((item) => ({ quantity: item.quantity, rate: item.sellingPrice })),
        lockedRate,
        postedLocal
      );
    } catch {
      localPrices = null;
    }
  }
  return { localCurrency, lockedRate, localPrices };
}

function isUsdLocalView(currency: string | null | undefined, { display, quote }: EditView): boolean {
  return (
    currency === "USD" &&
    (display === "ZMW" || display === "CFA") &&
    quote != null &&
    Number.isFinite(quote) &&
    quote > 0
  );
}

function hydratedDisplayRate(
  usdRate: number,
  local: LocalPrices[number] | null,
  voucherCurrency: string | null | undefined,
  view: EditView
): number {
  if (isUsdLocalView(voucherCurrency, view) && view.quote != null) {
    return new Decimal(usdRate)
      .times(view.quote)
      .toDecimalPlaces(view.display === "CFA" ? 0 : 2, Decimal.ROUND_HALF_UP)
      .toNumber();
  }
  if (local === null) return usdRate;
  return view.display === "USD" ? Number(usdRate.toFixed(2)) : local.toNumber();
}

type EditPricing = ReturnType<typeof readPostedLocalPrices> & {
  voucherCurrency: PosEditVoucher["currency"];
  view: EditView;
};

function hydratedRates(item: PosEditSalesItem, index: number, pricing: EditPricing) {
  const storedUsd = Number(item.sellingPrice ?? 0);
  const local = pricing.localPrices?.[index] ?? null;
  const usdRate = local === null ? storedUsd : local.div(pricing.lockedRate).toNumber();
  const rate = hydratedDisplayRate(usdRate, local, pricing.voucherCurrency, pricing.view);
  return { usdRate, rate };
}

function hydratedRow(item: PosEditSalesItem, index: number, pricing: EditPricing): SaleRow {
  const quantity = Number(item.quantity ?? 0);
  const { usdRate, rate } = hydratedRates(item, index, pricing);
  return {
    id: String(index + 1),
    itemName: item.stockItemName || "",
    stockItemCode: item.stockItemCode || "",
    stockItemId: item.stockItemId ? Number(item.stockItemId) : undefined,
    salesItemId: item.id,
    quantity,
    rate,
    rateUSD: usdRate,
    amount:
      (pricing.view.display ?? pricing.localCurrency) === "ZMW"
        ? posDisplayLineAmount("ZMW", quantity, rate)
        : new Decimal(quantity).times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
    configuredPrice: parseFloat(String(item.configuredPrice || "0")) || undefined,
  };
}

export function hydratePosEditRows(voucher: PosEditVoucher, items: PosEditSalesItem[], view: EditView): SaleRow[] {
  const pricing = { ...readPostedLocalPrices(voucher, items), voucherCurrency: voucher.currency, view };
  const rows = items.map((item, index) => hydratedRow(item, index, pricing));
  rows.push({
    id: String(rows.length + 1),
    itemName: "",
    stockItemCode: "",
    stockItemId: undefined,
    salesItemId: undefined,
    quantity: 0,
    rate: 0,
    rateUSD: 0,
    amount: 0,
    configuredPrice: undefined,
  });
  return rows;
}
