import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  syncOtherChargesInput,
  type OtherChargeInput,
  prepareVoucherCharges,
  resolveChargeAmount,
  resolveCompanyId,
  chargeDescription,
} from "./otherChargePosting";
/**
 * factoryContainersRoutes: FactoryContainerOtherCharges endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { parseId } from "../../../lib/parseId";

import { logger } from "../../../lib/logger";
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../../../services/factory/currencyConversion";
import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";
import { FactoryFxRateRequiredError, factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { factoryContainers, factoryContainerOtherCharges, vouchers } from "@shared/schema";
import { eq, and, ilike } from "drizzle-orm";
import { postFactoryVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { sumMoney, toMoney } from "../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";

import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

/** The container's other charges become exactly the prepared list. */
async function replaceContainerChargesTx(
  tx: DbTransaction,
  containerId: number,
  companyId: number,
  preparedCharges: ReturnType<typeof prepareVoucherCharges>["preparedCharges"]
) {
  await tx
    .delete(factoryContainerOtherCharges)
    .where(
      and(
        eq(factoryContainerOtherCharges.containerId, containerId),
        eq(factoryContainerOtherCharges.companyId, companyId)
      )
    );

  const insertValues = preparedCharges.map(({ fxRate: _fxRate, ...charge }) => charge);
  return insertValues.length > 0 ? await tx.insert(factoryContainerOtherCharges).values(insertValues).returning() : [];
}

export function registerFactoryContainerOtherChargesRoutes(app: Express) {
  app.get("/api/factory/containers/:id/other-charges", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const containerId = parseId(req.params.id);
      if (containerId === null) return res.status(400).json({ message: "Invalid id" });
      const charges = await db
        .select()
        .from(factoryContainerOtherCharges)
        .where(
          and(
            eq(factoryContainerOtherCharges.containerId, containerId),
            eq(factoryContainerOtherCharges.companyId, companyId)
          )
        )
        .orderBy(factoryContainerOtherCharges.createdAt);
      res.json(charges);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/factory/containers/:id/other-charges/sync",
    requireAuth,
    validateRequest(syncOtherChargesInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const containerId = validatedInput(req, syncOtherChargesInput).params.id;
        const { charges } = req.body as { charges?: OtherChargeInput[]; isCreate?: boolean };
        if (charges !== undefined && !Array.isArray(charges)) {
          return res.status(400).json({ message: "charges must be an array" });
        }

        // Load and scope the container before any mutation. A foreign/nonexistent
        // container must never cause old charge rows or vouchers to be removed.
        const [container] = await db
          .select({
            id: factoryContainers.id,
            supplierId: factoryContainers.supplierId,
            containerNumber: factoryContainers.containerNumber,
            currencyCode: factoryContainers.currencyCode,
            fxRateToUsd: factoryContainers.fxRateToUsd,
            fxRateConfirmed: factoryContainers.fxRateConfirmed,
            arrivalDate: factoryContainers.arrivalDate,
            createdAt: factoryContainers.createdAt,
          })
          .from(factoryContainers)
          .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)))
          .limit(1);
        if (!container) return res.status(404).json({ message: "Container not found" });

        const { voucherDate, preparedCharges } = prepareVoucherCharges(req, container);
        for (const rawCharge of charges ?? []) {
          const description = chargeDescription(rawCharge);
          if (!description) return res.status(400).json({ message: "Charge description is required" });

          const resolveLedgerAccount = async () => {
            let ledgerAccountId = rawCharge.ledgerAccountId || null;
            if (!ledgerAccountId) {
              const code = ("OC_" + description.toUpperCase().replace(/[^A-Z0-9]/g, "_")).slice(0, 50);
              ledgerAccountId = await getOrCreateLedgerAccount(companyId, code, description);
            }
            return ledgerAccountId;
          };
          const ledgerAccountId = await resolveLedgerAccount();

          const { chargeAmt, chargeCcy } = resolveChargeAmount(rawCharge, container);
          if (!chargeAmt) {
            return res.status(400).json({ message: `Invalid amount for ${description}` });
          }

          let fxRate: string | null = null;
          const postCharge = async () => {
            if (chargeAmt.gt(0) && ledgerAccountId) {
              const useStoredRate = chargeCcy !== "USD" && chargeCcy === (container.currencyCode || "USD");
              if (useStoredRate) {
                const { fxRate: storedRate, looksSet } = resolveStoredFxRate(
                  chargeCcy,
                  container.fxRateToUsd,
                  container.fxRateConfirmed
                );
                if (!looksSet) {
                  return {
                    value: res.status(400).json({ message: new UnresolvedExchangeRateError(chargeCcy).message }),
                  };
                }
                fxRate = String(storedRate);
              } else if (chargeCcy === "USD") {
                fxRate = "1";
              } else {
                // Phase 19 C (M2): the recorded factory rate on or before the voucher date, or 409.
                fxRate = (await factoryDocumentRate(db, companyId, chargeCcy, voucherDate)).rate;
              }
            }
            return null;
          };
          const postChargeResult = await postCharge();
          if (postChargeResult) return postChargeResult.value;

          preparedCharges.push({
            companyId,
            containerId,
            description,
            amount: rawCharge.amount,
            currencyCode: chargeCcy,
            ledgerAccountId,
            fxRate,
          });
        }

        const total = sumMoney(preparedCharges.map((charge) => charge.amount));
        const hasPostableCharge = preparedCharges.some(
          (charge) => toMoney(charge.amount).gt(0) && !!charge.ledgerAccountId
        );
        const resolvePayableAccount = async () =>
          hasPostableCharge
            ? await getOrCreateLedgerAccount(companyId, "FACTORY_CHARGES_PAYABLE", "Factory Charges Payable")
            : null;
        const payableAccId = await resolvePayableAccount();

        const result = await db.transaction(async (tx) => {
          // Void any previously created other-charge vouchers for this container
          // and replace the charge set atomically with the newly prepared set.
          const ocPrefix = `FACTORY-OC-${containerId}-%`;
          const existingVouchers = await tx
            .select({ id: vouchers.id })
            .from(vouchers)
            .where(
              and(
                eq(vouchers.companyId, companyId),
                eq(vouchers.sourceModule, "FACTORY"),
                ilike(vouchers.voucherNumber, ocPrefix)
              )
            );
          if (existingVouchers.length > 0) {
            const voucherIds = existingVouchers.map((voucher) => voucher.id);
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds,
              reason: "factory-container-other-charge-delete",
              actor: sessionRetirementActor(req),
            });
          }

          const newCharges = await replaceContainerChargesTx(tx, containerId, companyId, preparedCharges);

          await tx
            .update(factoryContainers)
            .set({ otherCharges: total.toFixed(2) })
            .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));

          for (let index = 0; index < newCharges.length; index += 1) {
            const charge = newCharges[index];
            const prepared = preparedCharges[index];
            const chargeAmt = toMoney(charge.amount);
            if (chargeAmt.lte(0) || !charge.ledgerAccountId || !prepared.fxRate || !payableAccId) continue;

            const chargeCcy = charge.currencyCode || "USD";
            // Phase 22 (C): through the engine with the charge's posting identity;
            // FACTORY-OC-{container}-{charge}- family number with the generation
            // (was Date.now()). Dr Factory Charges Payable / Cr the charge account.
            await postFactoryVoucherTx(tx, {
              companyId,
              voucherNumber: (generation) => `FACTORY-OC-${containerId}-${charge.id}-${generation}`,
              voucherDate,
              description: `${charge.description} - container ${container.containerNumber}`,
              currency: chargeCcy,
              fxRateToUsd: prepared.fxRate,
              source: { sourceType: "factory-container-other-charge", sourceId: charge.id, phase: "voucher" },
              lines: [
                {
                  ledgerAccountId: payableAccId,
                  debit: chargeAmt,
                  narration: `${charge.description} payable - container ${container.containerNumber}`,
                },
                {
                  ledgerAccountId: charge.ledgerAccountId,
                  credit: chargeAmt,
                  narration: `${charge.description} - container ${container.containerNumber}`,
                },
              ],
            });
          }

          return newCharges;
        });

        res.json({ charges: result, total: total.toFixed(2) });
      } catch (error: unknown) {
        if (error instanceof FactoryFxRateRequiredError) return res.status(409).json(error.body);
        logger.error("Error syncing container other charges:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
