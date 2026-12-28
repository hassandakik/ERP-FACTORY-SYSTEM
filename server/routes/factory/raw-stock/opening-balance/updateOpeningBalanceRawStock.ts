// Extracted from ./crud.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { resolveStoredFxRateOrThrow } from "../../../../services/factory/currencyConversion";
import { syncContainerCommissionJournalTx } from "../../../../services/factory/containerCommissionJournal";
import { factoryContainers, factoryRawStock } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { parseMoneyInput } from "../../../../lib/money";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import {
  parseCommission,
  openingCostUsd,
  storedCommission,
  resolveSupplier,
} from "../../../../services/factory/raw-stock/opening-balance/openingStockCosts";
import { editOpeningRawStockTx } from "../../../../services/factory/factory-stock-writes/factoryRawStockWrites";

export async function updateOpeningBalanceRawStock(req: Request, res: Response) {
  try {
    const companyId = resolveActiveCompanyId(req);
    if (!companyId) return sendNoCompanySelected(res);

    const id = parseId(req.params.id);

    if (id === null || isNaN(id)) return res.status(400).json({ message: "Invalid id" });

    const {
      supplierId: reqSupplierId,
      supplierName,
      receivedKg,
      costPerKg,
      currencyCode,
      fxRateToUsd,
      notes,
      commissionAmount,
      commissionCurrencyCode,
      commissionPersonName,
      commissionNotes,
      commissionFxRateToUsd,
    } = req.body;
    // A non-numeric value used to pass these checks (NaN <= 0 is false) and was stored as NaN.
    const kgInput = receivedKg !== undefined ? parseMoneyInput(receivedKg) : undefined;
    const hasReceivedKgMustBe = () => kgInput !== undefined && (kgInput === null || kgInput.lte(0));
    if (hasReceivedKgMustBe()) {
      return res.status(400).json({ message: "Received KG must be positive" });
    }
    const costInput = costPerKg !== undefined ? parseMoneyInput(costPerKg) : undefined;
    const hasCostPerKgMust = () => costInput !== undefined && (costInput === null || costInput.lt(0));
    if (hasCostPerKgMust()) {
      return res.status(400).json({ message: "Cost per KG must be non-negative" });
    }
    const fxInput = fxRateToUsd !== undefined ? parseMoneyInput(fxRateToUsd) : undefined;
    if (fxInput !== undefined && (fxInput === null || fxInput.lte(0))) {
      return res.status(400).json({ message: "FX rate must be positive" });
    }
    const commission = parseCommission(commissionAmount, commissionFxRateToUsd);
    if ("message" in commission) return res.status(400).json({ message: commission.message });
    const { commissionInput, commissionFxInput } = commission;
    const [rawStockRow] = await db
      .select({ id: factoryRawStock.id, containerId: factoryRawStock.containerId })
      .from(factoryRawStock)
      .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
      .where(
        and(
          eq(factoryRawStock.id, id),
          eq(factoryRawStock.companyId, companyId),
          eq(factoryContainers.status, "OPENING_BALANCE")
        )
      )
      .limit(1);

    if (!rawStockRow) return res.status(404).json({ message: "Opening balance record not found" });

    await db.transaction(async (tx) => {
      const rawUpdates: Record<string, unknown> = {};
      const containerUpdates: Record<string, unknown> = {};

      if (kgInput) {
        const kgText = String(kgInput.toNumber());
        rawUpdates.receivedKg = kgText;
        containerUpdates.totalKg = kgText;
        containerUpdates.declaredKg = kgText;
        containerUpdates.actualReceivedKg = kgText;
      }

      const effectiveCurrency = currencyCode || undefined;
      const effectiveFx = fxInput ? fxInput.toNumber() : undefined;
      const effectiveCost = costInput ? costInput.toNumber() : undefined;

      if (effectiveCost !== undefined) {
        rawUpdates.costPerKg = String(effectiveCost);
        containerUpdates.ratePerKg = String(effectiveCost);
      }
      if (effectiveCurrency !== undefined) containerUpdates.currencyCode = effectiveCurrency;
      if (effectiveFx !== undefined) {
        // An explicit rate from the caller is a confirmed rate; without the
        // flag the next cost-only edit could not resolve it.
        containerUpdates.fxRateToUsd = String(effectiveFx);
        containerUpdates.fxRateConfirmed = true;
      }

      if (effectiveCost !== undefined || effectiveFx !== undefined || effectiveCurrency !== undefined) {
        const [current] = await tx
          .select({
            costPerKg: factoryRawStock.costPerKg,
            currencyCode: factoryContainers.currencyCode,
            fxRateToUsd: factoryContainers.fxRateToUsd,
            fxRateConfirmed: factoryContainers.fxRateConfirmed,
          })
          .from(factoryRawStock)
          .innerJoin(factoryContainers, eq(factoryRawStock.containerId, factoryContainers.id))
          .where(eq(factoryRawStock.id, id))
          .limit(1);

        const costUsd = openingCostUsd(current, effectiveCost, effectiveCurrency, effectiveFx);
        rawUpdates.costPerKgUsd = costUsd.toString();
        containerUpdates.ratePerKgUsd = costUsd.toString();
      }

      if (notes !== undefined) containerUpdates.notes = notes;

      applyCommissionFields();
      await updateCommissionUsd(id);
      function applyCommissionFields() {
        // Phase 4: commission field edits on OB raw-stock
        if (commissionInput) rawUpdates.commissionAmount = String(commissionInput.toNumber());
        if (commissionCurrencyCode !== undefined) rawUpdates.commissionCurrencyCode = commissionCurrencyCode;
        if (commissionPersonName !== undefined) rawUpdates.commissionPersonName = commissionPersonName;
        if (commissionNotes !== undefined) rawUpdates.commissionNotes = commissionNotes;
        if (commissionFxInput) rawUpdates.commissionFxRateToUsd = String(commissionFxInput.toNumber());
      }
      async function updateCommissionUsd(id: number) {
        if (
          commissionAmount !== undefined ||
          commissionFxRateToUsd !== undefined ||
          commissionCurrencyCode !== undefined
        ) {
          const [cur] = await tx
            .select({
              commissionAmount: factoryRawStock.commissionAmount,
              commissionCurrencyCode: factoryRawStock.commissionCurrencyCode,
              commissionFxRateToUsd: factoryRawStock.commissionFxRateToUsd,
            })
            .from(factoryRawStock)
            .where(eq(factoryRawStock.id, id))
            .limit(1);
          rawUpdates.commissionAmountUsd = convertedCommission(cur);
        }
        function convertedCommission(
          cur:
            | Pick<
                typeof factoryRawStock.$inferSelect,
                "commissionAmount" | "commissionCurrencyCode" | "commissionFxRateToUsd"
              >
            | undefined
        ) {
          const storedCommCurr = cur?.commissionCurrencyCode ?? "USD";
          const resolvedCommCurr = commissionCurrencyCode ?? storedCommCurr;
          // The stored rate belongs to the stored currency: a currency change
          // must bring its own rate (EUR 1.5 is not a TZS rate).
          if (resolvedCommCurr !== "USD" && resolvedCommCurr !== storedCommCurr && commissionFxInput === undefined) {
            throw new Error(
              `Commission currency changed to ${resolvedCommCurr}: provide commissionFxRateToUsd for it.`
            );
          }
          const resolvedCommFx =
            resolvedCommCurr === "USD"
              ? 1
              : resolveStoredFxRateOrThrow(resolvedCommCurr, commissionFxRateToUsd ?? cur?.commissionFxRateToUsd);
          // A rate- or currency-only edit converts the stored amount, not zero.
          const resolvedCommAmt = commissionInput ?? storedCommission(cur?.commissionAmount);
          return resolvedCommCurr === "USD"
            ? String(resolvedCommAmt.toNumber())
            : resolvedCommAmt.times(resolvedCommFx).toString();
        }
      }

      await resolveSupplier(tx, companyId, reqSupplierId, supplierName, containerUpdates);

      if (Object.keys(rawUpdates).length > 0) {
        await editOpeningRawStockTx(tx, { companyId, rawStockId: id }, rawUpdates);
      }
      if (Object.keys(containerUpdates).length > 0) {
        await tx
          .update(factoryContainers)
          .set(containerUpdates)
          .where(eq(factoryContainers.id, rawStockRow.containerId));
      }
      // Wave 14: the commission journal follows the edited row (amount,
      // currency, rate, or the container's supplier/currency/rate it reads).
      const commissionInputsChanged = needsJournal();
      function needsJournal() {
        return (
          commissionAmount !== undefined ||
          commissionCurrencyCode !== undefined ||
          commissionFxRateToUsd !== undefined ||
          "supplierId" in containerUpdates ||
          "currencyCode" in containerUpdates ||
          "fxRateToUsd" in containerUpdates
        );
      }
      if (commissionInputsChanged) {
        await syncContainerCommissionJournalTx(tx, companyId, rawStockRow.containerId);
      }
    });

    res.json({ message: "Opening balance updated successfully" });
  } catch (error: unknown) {
    logger.error("Error updating opening balance:", { error: error });
    res.status(400).json({ message: getErrorMessage(error) });
  }
}
