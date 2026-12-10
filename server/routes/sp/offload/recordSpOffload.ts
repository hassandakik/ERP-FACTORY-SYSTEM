// Extracted from ./spOffloadRoutes.ts
import { eq, and, isNull } from "drizzle-orm";
import { ledgerAccounts, spContainers, spOffloads, spOffloadCharges, spStockMovements } from "@shared/schema";
import { adjustSpInventoryAtomic } from "../../../services/sp/spInventoryIntegrity";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../../services/sp/spReleasePolicy";
import { sumMoney, toMoney } from "../../../lib/money";
import { postFactoryVoucherTx, type FactoryVoucherLine } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import type { DbTransaction } from "../../../db";
import type { readSpOffloadRequest } from "./readSpOffloadRequest";
import type { lockSpOffloadContainer } from "./lockSpOffloadContainer";
import type { postSpOffloadJournals } from "./postSpOffloadJournals";
import { SpOffloadRouteError } from "./lockSpOffloadContainer";

const CONTAINER_ALREADY_OFFLOADED_MESSAGE = "Container is already offloaded";

export async function recordSpOffload(
  {
    companyId,
    offloadDate,
    stockAcct,
    offloadLocation,
    container,
    charges,
    containerLines,
    spSource,
    totalQty,
    totalBaseCost,
    totalLandedCost,
    totalFinalCost,
    voucherA,
    chargeAmount,
    discountFactor,
    landedPerUnit,
  }: Pick<
    Extract<Awaited<ReturnType<typeof readSpOffloadRequest>>, { done: false }>,
    "companyId" | "offloadDate" | "stockAcct" | "offloadLocation"
  > &
    Pick<Awaited<ReturnType<typeof lockSpOffloadContainer>>, "container" | "charges" | "containerLines"> &
    Pick<
      Awaited<ReturnType<typeof postSpOffloadJournals>>,
      | "spSource"
      | "totalQty"
      | "totalBaseCost"
      | "totalLandedCost"
      | "totalFinalCost"
      | "voucherA"
      | "chargeAmount"
      | "discountFactor"
      | "landedPerUnit"
    >,
  stockCredits: FactoryVoucherLine[],
  tx: DbTransaction
) {
  const stockDebit = sumMoney(stockCredits.map((line) => line.credit ?? 0));
  const { voucher: voucherB } = await postFactoryVoucherTx(tx, {
    companyId,
    voucherNumber: (generation) => `SP-STOCK-${container.id}-${generation}`,
    voucherDate: offloadDate,
    description: `Stock offload — ${container.supplierName} inv ${container.invoiceNumber}`,
    currency: SP_RELEASE_CURRENCY,
    fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
    sourceModule: "SP",
    source: spSource("stock"),
    lines: [
      {
        ledgerAccountId: stockAcct.id,
        debit: stockDebit,
        narration: `Stock received — ${totalQty} units from container #${container.id}`,
      },
      ...stockCredits.filter((line) => toMoney(line.credit ?? 0).greaterThan(0)),
    ],
  });

  const [offload] = await tx
    .insert(spOffloads)
    .values({
      companyId,
      containerId: container.id,
      offloadDate,
      totalQty: totalQty.toFixed(),
      totalBaseCostUsd: totalBaseCost.toFixed(),
      totalLandedCostUsd: totalLandedCost.toFixed(),
      totalFinalCostUsd: totalFinalCost.toFixed(),
      voucherIdReversal: voucherA.id,
      voucherIdStock: voucherB.id,
    })
    .returning();

  const postedCharges = charges.filter((c) => chargeAmount(c).greaterThan(0));
  if (postedCharges.length > 0) {
    await tx.insert(spOffloadCharges).values(
      postedCharges.map((c) => ({
        offloadId: offload.id,
        companyId,
        chargeType: c.chargeType,
        description: c.description || null,
        amountUsd: chargeAmount(c).toFixed(),
        prepaidChargeId: c.prepaidChargeId ? parseInt(c.prepaidChargeId) : null,
        creditLedgerAccountId:
          c.chargeType === "parent_agent" && c.parentAgentAccountId
            ? parseInt(c.parentAgentAccountId)
            : c.creditLedgerAccountId
              ? parseInt(c.creditLedgerAccountId)
              : null,
        creditBankAccountId: c.creditBankAccountId ? parseInt(c.creditBankAccountId) : null,
      }))
    );
  }

  const agentCharges = postedCharges.filter((c) => c.chargeType === "parent_agent" && c.parentAgentAccountId);
  if (agentCharges.length > 0) {
    const [hadiSpInterco] = await tx
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, 1),
          eq(ledgerAccounts.subType, "hadi_sp_intercompany"),
          isNull(ledgerAccounts.deletedAt)
        )
      );
    if (!hadiSpInterco)
      throw new Error("HADI L'SHI intercompany account not found (SP-IC). Run startup migrations or contact admin.");
    const agentLines: FactoryVoucherLine[] = agentCharges.map((ac) => ({
      ledgerAccountId: parseInt(ac.parentAgentAccountId ?? ""),
      debit: chargeAmount(ac).toDecimalPlaces(2),
      narration: `Agent charge for SP container #${container.id}${ac.description ? ` — ${ac.description}` : ""}`,
    }));
    const totalAgentAmt = sumMoney(agentLines.map((line) => line.debit ?? 0));
    await postFactoryVoucherTx(tx, {
      companyId: 1,
      voucherNumber: (generation) => `SP-AGENT-${container.id}-${generation}`,
      voucherDate: offloadDate,
      description: `Agent charges for SP offload — ${container.supplierName} inv ${container.invoiceNumber}`,
      currency: SP_RELEASE_CURRENCY,
      fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
      sourceModule: "SP",
      source: spSource("parent-agent"),
      lines: [
        ...agentLines,
        {
          ledgerAccountId: hadiSpInterco.id,
          credit: totalAgentAmt,
          narration: `SP offload agent charges total — container #${container.id}`,
        },
      ],
    });
  }

  for (const line of containerLines) {
    const qty = toMoney(line.qty);
    const baseUnitCost = toMoney(line.unitRateUsd).times(discountFactor);
    const finalUnitCost = baseUnitCost.plus(landedPerUnit);
    const [movement] = await tx
      .insert(spStockMovements)
      .values({
        companyId,
        containerId: container.id,
        offloadId: offload.id,
        containerLineId: line.id,
        articleCode: line.articleCode,
        description: line.description || null,
        stockItemId: line.stockItemId || null,
        locationId: offloadLocation.id,
        qtyIn: qty.toFixed(),
        qtyRemaining: qty.toFixed(),
        baseUnitCostUsd: baseUnitCost.toFixed(),
        landedUnitCostUsd: landedPerUnit.toFixed(),
        finalUnitCostUsd: finalUnitCost.toFixed(),
      })
      .returning();
    await adjustSpInventoryAtomic(tx, {
      companyId,
      locationId: offloadLocation.id,
      stockItemId: line.stockItemId,
      deltaQty: qty.toNumber(),
      incomingRate: finalUnitCost.toNumber(),
      context: `SP offload container #${container.id} line #${line.id}`,
      sourceVoucherType: "SP_OFFLOAD",
      sourceVoucherId: offload.id,
    });
    if (!movement) throw new Error(`SP offload container #${container.id} failed to create its stock movement`);
  }

  const [closedContainer] = await tx
    .update(spContainers)
    .set({ status: "offloaded" })
    .where(
      and(eq(spContainers.id, container.id), eq(spContainers.companyId, companyId), eq(spContainers.status, "open"))
    )
    .returning({ id: spContainers.id });
  if (!closedContainer) {
    throw new SpOffloadRouteError(CONTAINER_ALREADY_OFFLOADED_MESSAGE, 409, "SP_OFFLOAD_STATE_CONFLICT");
  }
  return offload;
}
