import { toMoney } from "../../../../lib/money";
import type { CurrencyBucket, SettlementRowInput } from "./computeSettlementCurrencyGroups";

export function allocateSupplierCharges<Row>(
  allSupplierCharges: { amount: string | null; currencyCode: string | null }[],
  bucket: (cc: string) => CurrencyBucket<Row>
) {
  for (const oc of allSupplierCharges) {
    const chargeBucket = bucket(oc.currencyCode || "USD");
    chargeBucket.totalOtherCharges = chargeBucket.totalOtherCharges.plus(toMoney(oc.amount));
    chargeBucket.totalValue = chargeBucket.totalValue.plus(toMoney(oc.amount));
  }
}

export function accumulateSettlement<Row extends SettlementRowInput>(
  s: Row,
  bucket: (cc: string) => CurrencyBucket<Row>
) {
  const cc = s.currencyCode;
  const own = bucket(cc);
  own.containers.push(s);
  own.totalKg = own.totalKg.plus(toMoney(s.actualReceivedKg || s.totalKg));
  own.totalValue = own.totalValue.plus(toMoney(s.value));
  // Commission goes into its own currency bucket (not necessarily the container's currency)
  const commCc = s.commissionCurrencyCode || cc;
  const totalCommAmt = toMoney(s.totalCommission);
  if (totalCommAmt.gt(0)) {
    const comm = bucket(commCc);
    comm.totalCommission = comm.totalCommission.plus(totalCommAmt);
  }
  const directCommAmt = toMoney(s.commissionAmount);
  if (directCommAmt.gt(0)) {
    const comm = bucket(commCc);
    comm.totalDirectCommission = comm.totalDirectCommission.plus(directCommAmt);
  }
  // Freight always shows in its own currency bucket in the balance totals (currencyGroups);
  // it just doesn't create individual ledger rows until the user does an FX conversion.
  const freightAmt = toMoney(s.freight);
  const freightCc = s.freightCurrencyCode || cc;
  if (freightAmt.gt(0)) {
    const freightBucket = bucket(freightCc);
    freightBucket.totalFreight = freightBucket.totalFreight.plus(freightAmt);
    if (freightCc !== cc) {
      freightBucket.totalValue = freightBucket.totalValue.plus(freightAmt);
    }
  }
}
