import {
  chargeAccounting,
  loadChargeContainer,
} from "../../../services/factory/post-offload-charge/postOffloadChargeChecks";
// Extracted from ./rawStockContainerRoutes.ts to keep that module under the source-size cap.
import { parseId } from "../../../lib/parseId";
import { toMoney } from "../../../lib/money";
import { errorStatus, getErrorMessage } from "../../../lib/httpHandlers";
import { HttpError } from "../../../lib/httpError";
import { getClientDate } from "../../../lib/dateUtils";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { type AccountingContext, applyPostOffloadChargeMutation } from "../../../services/factory/post-offload-charge";
import type { CascadeResult } from "../../../services/factory/raw-stock-cost-cascade/rawStockCostCascade";
import { FactoryFxRateRequiredError } from "../../../services/factory/factoryDocumentFxRate";
import { factoryContainers, factoryOffloadAdditionalCharges, factoryRawStock } from "@shared/schema";
import { and, desc, eq } from "drizzle-orm";
import { positiveRequestAmount, resolvePostOffloadChargeFx } from "./registerContainerDutyConfirmRoute";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { createPostOffloadChargesInput } from "./containerChargeRouteSchemas";
import { defined } from "@shared/defined";

function affectedBatchesResponse(cascadeResult: CascadeResult | null) {
  return (cascadeResult?.affectedBatches ?? []).map((b) => ({
    batchId: b.batchId,
    batchCode: b.batchCode,
    status: b.status ?? null,
    wasCompleted: b.wasCompleted,
    weightKgFromContainer: b.weightKgFromContainer,
    oldCostPerKg: b.oldCostPerKg,
    newCostPerKg: b.newCostPerKg,
  }));
}

export function registerPostOffloadChargeRoutes(app: Express) {
  // ── Post-offload charges: add duties/charges after a container has been offloaded ──
  app.post(
    "/api/factory/containers/:id/post-offload-charges",
    requireAuth,
    validateRequest(createPostOffloadChargesInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const containerId = validatedInput(req, createPostOffloadChargesInput).params.id;

        const { charges, txDate: reqTxDate } = req.body;
        if (!Array.isArray(charges) || charges.length === 0) {
          return res.status(400).json({ message: "At least one charge is required" });
        }

        const validCharges = charges.filter((c) => positiveRequestAmount(c.amount));
        if (validCharges.length === 0) {
          return res.status(400).json({ message: "All charge amounts are zero" });
        }

        const loaded = await loadChargeContainer(companyId, containerId);
        const { container, containerCcy, containerFxRate } = loaded;
        const txDate = reqTxDate || getClientDate(req);

        const userId = chargeAuthor(req);

        // Resolve FX and accounting context BEFORE transaction (may call external APIs)
        const resolvedChargeInputs: Array<{
          fxRateToUsd: number;
          fxRateConfirmed: boolean;
          fxRateDate: string;
          accountingCtx: AccountingContext;
        }> = [];

        const postCharges = async () => {
          for (const charge of validCharges) {
            const chargeCcy = charge.currencyCode || "USD";
            let fxResolved: { fxRateToUsd: number; fxRateConfirmed: boolean; fxRateDate: string };
            try {
              fxResolved = await resolvePostOffloadChargeFx({
                chargeCcy,
                containerCcy,
                containerFxRate,
                containerFxRateDateOffload: container.fxRateDateOffload || null,
                containerFxConfirmed: !!container.fxRateConfirmed,
                txDate,
                companyId,
              });
            } catch (e: unknown) {
              if (e instanceof FactoryFxRateRequiredError) return { value: res.status(409).json(e.body) };
              return { value: res.status(400).json({ message: getErrorMessage(e) }) };
            }

            const acctCtx = await chargeAccounting(charge, companyId);

            resolvedChargeInputs.push({ ...fxResolved, accountingCtx: acctCtx });
          }
          return null;
        };
        const postChargesResult = await postCharges();
        if (postChargesResult) return postChargesResult.value;

        const oldContainerCostPerKgUsd = toMoney(container.ratePerKgUsd).toNumber();
        const oldContainerTotalUsd = toMoney(container.finalPayableAmountUsd).toNumber();

        const allCascadeResults: CascadeResult[] = [];

        const lastResult = await db.transaction(async (tx) => {
          let last: Awaited<ReturnType<typeof applyPostOffloadChargeMutation>> | null = null;
          for (let i = 0; i < validCharges.length; i++) {
            const charge = validCharges[i];
            const { fxRateToUsd, fxRateConfirmed, fxRateDate, accountingCtx } = resolvedChargeInputs[i];

            const mutResult = await applyPostOffloadChargeMutation(tx, {
              action: "CREATE",
              companyId,
              containerId,
              txDate,
              userId,
              chargeData: {
                description: charge.description || "Post-offload charge",
                amount: defined(positiveRequestAmount(charge.amount), "validated charge amount").toNumber(),
                currencyCode: charge.currencyCode || "USD",
                fxRateToUsd,
                fxRateConfirmed,
                fxRateDate,
                ledgerAccountId: charge.ledgerAccountId ? parseInt(charge.ledgerAccountId) : null,
                supplierId: charge.supplierId ? parseInt(charge.supplierId) : null,
              },
              accountingCtx,
            });

            last = mutResult;
            if (mutResult.cascadeResult) allCascadeResults.push(mutResult.cascadeResult);
          }
          return last;
        });

        const cascadeResult = allCascadeResults[allCascadeResults.length - 1] || null;
        const r = defined(lastResult, "post-offload charge result");

        // Fetch updated raw-stock row for response
        const [newRawStock] = await db
          .select()
          .from(factoryRawStock)
          .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)));

        res.json({
          message: "Post-offload charges added and costs recalculated",
          containerId,
          oldContainerCostPerKgUsd,
          newContainerCostPerKgUsd: r.newContainerCostPerKgUsd,
          oldContainerTotalUsd,
          newContainerTotalUsd: toMoney(
            String(
              (
                await db
                  .select({ v: factoryContainers.finalPayableAmountUsd })
                  .from(factoryContainers)
                  .where(eq(factoryContainers.id, containerId))
              )[0]?.v || "0"
            )
          ).toNumber(),
          rawStockRowsUpdated: cascadeResult?.rawStockRowsUpdated ?? 0,
          supplierLockedRateOld: r.supplierLockedRateBefore ? toMoney(r.supplierLockedRateBefore).toNumber() : null,
          supplierLockedRateNew: r.supplierLockedRateAfter ? toMoney(r.supplierLockedRateAfter).toNumber() : null,
          supplierRemainingKg: r.supplierRemainingKg,
          containerReceivedKg: r.containerReceivedKg,
          containerRemainingKg: r.containerRemainingKg,
          remainingFraction: toMoney(r.remainingFraction).toNumber(),
          fullContainerValueDeltaUsd: r.fullContainerValueDeltaUsd,
          supplierInventoryValueDeltaUsd: r.supplierInventoryValueDeltaUsd,
          supplierValueBeforeUsd: r.supplierValueBeforeUsd,
          supplierValueAfterUsd: r.supplierValueAfterUsd,
          supplierLockedRateOldExact: r.supplierLockedRateBefore,
          supplierLockedRateNewExact: r.supplierLockedRateAfter,
          rawStockRateWasStale: false,
          affectedBatches: affectedBatchesResponse(cascadeResult),
          affectedBalesCount: cascadeResult?.affectedBales?.length ?? 0,
          rawStock: newRawStock,
        });
      } catch (error: unknown) {
        sendChargeError(res, error);
      }
    }
  );

  // ── GET /api/factory/containers/:id/post-offload-charges ─────────────────────
  // Returns charge history (active + undone) for a container, newest first.
  app.get("/api/factory/containers/:id/post-offload-charges", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const containerId = parseId(req.params.id);
      if (containerId === null) return res.status(400).json({ message: "Invalid id" });

      const rows = await db
        .select()
        .from(factoryOffloadAdditionalCharges)
        .where(
          and(
            eq(factoryOffloadAdditionalCharges.containerId, containerId),
            eq(factoryOffloadAdditionalCharges.companyId, companyId)
          )
        )
        .orderBy(desc(factoryOffloadAdditionalCharges.createdAt));

      res.json(rows);
    } catch (error: unknown) {
      logger.error("Error fetching post-offload charge history:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function sendChargeError(res: Response, error: unknown) {
  if (!(error instanceof HttpError)) logger.error("Error adding post-offload charges:", { error: error });
  res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
}

function chargeAuthor(req: Request) {
  return String(req.session.userId || req.user?.id || "system");
}
