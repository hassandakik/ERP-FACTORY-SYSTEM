// Extracted from ./spOffloadRoutes.ts
import Decimal from "decimal.js";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../../services/sp/spReleasePolicy";
import { sumMoney, toMoney } from "../../../lib/money";
import { postFactoryVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import type { DbTransaction } from "../../../db";
import type { lockSpOffloadContainer } from "./lockSpOffloadContainer";
import type { readSpOffloadRequest } from "./readSpOffloadRequest";
import type { SpOffloadChargeLine } from "../../../services/sp/offload/spOffloadTypes";

export async function postSpOffloadJournals(
  {
    container,
    containerLines,
    charges,
    companyId,
    offloadDate,
    otwClrAcct,
    otwAcct,
  }: Pick<Awaited<ReturnType<typeof lockSpOffloadContainer>>, "container" | "containerLines" | "charges"> &
    Pick<
      Extract<Awaited<ReturnType<typeof readSpOffloadRequest>>, { done: false }>,
      "companyId" | "offloadDate" | "otwClrAcct" | "otwAcct"
    >,
  tx: DbTransaction
) {
  // Phase 22 (C): exact Decimal amounts (were parseFloat sums) and every
  // journal through the engine with this offload's posting identity. The
  // SP-OTW-REV- / SP-STOCK- / SP-AGENT- family numbers are read as identity
  // (voucher lists, reconciliation), so they keep their prefix with the
  // container id and posting generation as the suffix (was Date.now()).
  const discountFactor = new Decimal(1).minus(toMoney(container.discountPct).div(100));
  const totalQty = sumMoney(containerLines.map((l) => l.qty));
  const totalBaseCost = sumMoney(
    containerLines.map((l) => toMoney(l.qty).times(toMoney(l.unitRateUsd)).times(discountFactor))
  );
  const chargeAmount = (charge: SpOffloadChargeLine) => toMoney(String(charge.amountUsd ?? "0"));
  const totalLandedCost = sumMoney(charges.map(chargeAmount));
  const landedPerUnit = totalQty.greaterThan(0) ? totalLandedCost.div(totalQty) : new Decimal(0);
  const totalFinalCost = totalBaseCost.plus(totalLandedCost);
  const invoiceTotal = toMoney(container.invoiceTotalUsd).toDecimalPlaces(2);
  const spSource = (phase: string) => ({
    sourceType: "sp-offload",
    sourceId: `${companyId}:${container.id}`,
    phase,
  });

  const { voucher: voucherA } = await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: (generation) => `SP-OTW-REV-${container.id}-${generation}`,
    voucherDate: offloadDate,
    description: `Goods OTW Reversal — ${container.supplierName} inv ${container.invoiceNumber}`,
    currency: SP_RELEASE_CURRENCY,
    fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
    sourceModule: "SP",
    source: spSource("otw-reversal"),
    lines: [
      {
        ledgerAccountId: otwClrAcct.id,
        debit: invoiceTotal,
        narration: `OTW Clearing reversal — container #${container.id}`,
      },
      {
        ledgerAccountId: otwAcct.id,
        credit: invoiceTotal,
        narration: `Goods OTW reversal — container #${container.id}`,
      },
    ],
  });
  return {
    discountFactor,
    totalQty,
    totalBaseCost,
    chargeAmount,
    totalLandedCost,
    landedPerUnit,
    totalFinalCost,
    spSource,
    voucherA,
  };
}
