import { sha256Hex } from "../../lib/sha256";
import Decimal from "decimal.js";
import type { DispatchFinancialSourceSnapshot } from "./dispatchTripFinancialSourceHelpers";

/** Single-use recovery for the reviewed Factory dispatch, not a generic repricing permission. */
export const jnah27 = {
  companyId: 12,
  orderId: 259,
  dispatchId: 27,
  customerId: 41,
  financialId: 12,
  postingDate: "2026-12-03",
  originalVoucherId: 19035,
  destinationVoucherId: 19036,
  originalSource: "51f28e5fb7323a706afcf1740e670017a873d0ec0bfc463ee88a1cdca6a88295",
  manifest: "387f1c7fd0c6c937578621ed043de7c88d0351f969a21a195699c4daceac98e1",
  event: "REVIEWED_JNAH27_ZERO_PRICE_AMENDMENT",
  prices: [
    { id: 52718, ref: "REF310741", code: "HMD12002", price: "80.00" },
    { id: 53127, ref: "REF311150", code: "HMD12587", price: "70.00" },
    { id: 53160, ref: "REF311183", code: "HMD11098", price: "20.00" },
    { id: 53279, ref: "REF311302", code: "HMD10778", price: "225.00" },
    { id: 53342, ref: "REF311365", code: "HMD12100", price: "45.00" },
    { id: 53368, ref: "REF311391", code: "HMD12002", price: "80.00" },
  ],
} as const;

export function isJnah27(s: { companyId: number; orderId: number; dispatchId: number }) {
  return s.companyId === jnah27.companyId && s.orderId === jnah27.orderId && s.dispatchId === jnah27.dispatchId;
}

export function amendJnahSource(source: DispatchFinancialSourceSnapshot): DispatchFinancialSourceSnapshot {
  if (
    !isJnah27(source) ||
    source.customerId !== jnah27.customerId ||
    source.closureHistoryId !== "14" ||
    source.sourceFingerprint !== jnah27.originalSource ||
    source.manifestFingerprint !== jnah27.manifest ||
    source.bales.length !== 77 ||
    source.goodsSubtotal !== "3568.00"
  ) {
    throw new Error("Dispatch #27 original signed evidence changed; no amendment applied");
  }
  const targets = new Map<number, (typeof jnah27.prices)[number]>(jnah27.prices.map((x) => [x.id, x]));
  const zeros = source.bales.filter((b) => new Decimal(b.lineTotal).isZero());
  if (
    zeros.length !== targets.size ||
    new Set(zeros.map((b) => b.baleId)).size !== targets.size ||
    zeros.some((b) => {
      const t = targets.get(b.baleId);
      return (
        !t ||
        b.baleReference !== t.ref ||
        b.articleCode !== t.code ||
        !new Decimal(b.priceUsed).isZero() ||
        !new Decimal(b.unitPrice).isZero()
      );
    })
  ) {
    throw new Error("Dispatch #27 zero-price bale set changed; no amendment applied");
  }
  const bales = source.bales.map((b) => {
    const t = targets.get(b.baleId);
    return t
      ? {
          ...b,
          priceUsed: t.price,
          unitPrice: new Decimal(t.price).toFixed(6),
          lineTotal: t.price,
          priceSource: "REVIEWED_SELLING_PRICE_AMENDMENT" as const,
        }
      : b;
  });
  const goodsSubtotal = bales.reduce((sum, b) => sum.plus(b.lineTotal), new Decimal(0)).toFixed(2);
  if (goodsSubtotal !== "4088.00") throw new Error("Dispatch #27 amended subtotal must equal USD 4,088.00");
  const sourceFingerprint = sha256Hex(
    JSON.stringify({ amendment: jnah27.event, original: source.sourceFingerprint, bales, goodsSubtotal })
  );
  return { ...source, bales, goodsSubtotal, sourceFingerprint };
}
