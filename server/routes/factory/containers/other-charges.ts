import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  syncOtherChargesInput,
  type OtherChargeInput,
  prepareVoucherCharges,
  resolveChargeAmount,
  resolveCompanyId,
  chargeDescription,
} from "./otherChargePosting";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { parseId } from "../../../lib/parseId";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../../../services/factory/currencyConversion";
import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";
import { FactoryFxRateRequiredError, factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { factoryContainers, factoryContainerOtherCharges } from "@shared/schema";
import { eq, and } from "drizzle-orm";

import { sumMoney, toMoney } from "../../../lib/money";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

import { syncContainerOtherCharges } from "../../../services/factory/containers/syncContainerOtherCharges";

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

        const result = await syncContainerOtherCharges({
          containerId,
          companyId,
          preparedCharges,
          total,
          payableAccId,
          voucherDate,
          container,
          retirementActor: sessionRetirementActor(req),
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
