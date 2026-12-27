// Extracted from ./daybookEditRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { asRecord, toPositiveInteger } from "@shared/typeGuards";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { recalculateContainerCosts } from "../../../services/factory/helpers/factoryRecordHelpers";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../../../services/factory/currencyConversion";
import {
  factoryContainerCommissions,
  factoryContainers,
  factoryDaybookEntries,
  factoryDaybookEntryEdits,
  factoryRawStock,
} from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type Decimal from "decimal.js";
import { toMoney } from "../../../lib/money";
import { parseDaybookCostEditRequest } from "./parseDaybookCostEditRequest";
import { loadDaybookCostEditContainer } from "./loadDaybookCostEditContainer";
import { applyDaybookCostEditTx } from "./applyDaybookCostEditTx";

// The handler checks the reason, amount and rate itself (parseMoneyInput).
const numeric = z.union([z.string(), z.number()]);
const costEditInput = {
  params: z.strictObject({ entryId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    newAmount: numeric.optional(),
    reason: z.string().optional(),
    newCurrencyCode: z.string().nullable().optional(),
    newFxRate: numeric.nullable().optional(),
  }),
} satisfies RequestSchemas;

function parseEntryMeta(metaJson: string | null): Record<string, unknown> {
  let meta: Record<string, unknown> = {};
  try {
    meta = asRecord(JSON.parse(metaJson || "{}")) ?? {};
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }
  return meta;
}

function isDirectContainerChargeType(txType: string): boolean {
  return txType === "FREIGHT" || txType === "DUTY" || txType === "OTHER_CHARGE";
}

function resolveEntryFx(requestFx: Decimal | null, entryCcy: string, storedFx: string | null): Decimal {
  let fx: Decimal;
  if (requestFx) {
    fx = requestFx; // fresh explicit request input — trust it even if it equals 1
  } else {
    // factory_daybook_entries has no fxRateConfirmed column yet, so this still relies on
    // the legacy value-based heuristic (rate>0 && rate!==1) as a stopgap — a genuine
    // confirmed 1.0 rate stored directly on a daybook entry would be misflagged here.
    const { fxRate: resolvedFx, looksSet } = resolveStoredFxRate(entryCcy, storedFx);
    if (!looksSet) throw new UnresolvedExchangeRateError(entryCcy);
    fx = toMoney(resolvedFx);
  }
  return fx;
}

export function registerDaybookCostEditRoute(app: Express) {
  // PATCH /api/factory/daybook/:entryId/cost-edit — Edit a container cost entry and cascade changes
  // Supports: OFFLOAD_RAW_STOCK, FREIGHT, COMMISSION, DUTY, OTHER_CHARGE
  // Restricted to admin/owner/developer. Triggers full container cost recalculation.
  app.patch(
    "/api/factory/daybook/:entryId/cost-edit",
    requireAuth,
    validateRequest(costEditInput),
    async (req: Request, res: Response) => {
      try {
        const daybookCostEditRequest = await parseDaybookCostEditRequest(req, res);
        if (daybookCostEditRequest.done) return daybookCostEditRequest.value;
        const { companyId, userId, entryId, reason, newCurrencyCode, parsedAmount, requestFx, amountText, entry } =
          daybookCostEditRequest;

        // Parse metaJson to determine exact source
        // metaJson is free-form persisted JSON, so it stays `unknown` until each
        // field below is coerced; asRecord keeps a non-object payload from
        // becoming property reads on a string or array.
        const meta = parseEntryMeta(entry.metaJson);

        // Resolve containerId from metaJson or txType + referenceId fallback
        const resolveContainer = async () => {
          let containerId: number | null = toPositiveInteger(meta.containerId) ?? null;
          if (!containerId) {
            if (isDirectContainerChargeType(entry.txType)) {
              containerId = entry.referenceId;
            } else if (entry.txType === "OFFLOAD_RAW_STOCK" && entry.referenceId !== null) {
              // referenceId = rawStock.id; look up containerId from rawStock
              const [rs] = await db
                .select({ containerId: factoryRawStock.containerId })
                .from(factoryRawStock)
                .where(eq(factoryRawStock.id, entry.referenceId));
              containerId = rs?.containerId ?? null;
            } else if (entry.txType === "COMMISSION" && entry.referenceId !== null) {
              // referenceId = commissionRecord.id; look up containerId from commission
              const [comm] = await db
                .select({ containerId: factoryContainerCommissions.containerId })
                .from(factoryContainerCommissions)
                .where(eq(factoryContainerCommissions.id, entry.referenceId));
              containerId = comm?.containerId ?? null;
            }
          }
          return containerId;
        };
        const containerId = await resolveContainer();
        if (!containerId) return res.status(400).json({ message: "Cannot resolve container from this daybook entry" });
        const resolvedContainerId = containerId;

        const daybookCostEditContainer = await loadDaybookCostEditContainer(
          { companyId, entry },
          containerId,
          res,
          meta
        );
        if (daybookCostEditContainer.done) return daybookCostEditContainer.value;
        const { container, supplierNarrationSuffix, beforeJson, sourceType } = daybookCostEditContainer;

        await db.transaction(async (tx) => {
          await applyDaybookCostEditTx(
            {
              sourceType,
              container,
              entry,
              parsedAmount,
              newCurrencyCode,
              requestFx,
              amountText,
              entryId,
              companyId,
              reason,
              userId,
            },
            tx,
            containerId,
            meta
          );

          // ── 2. Cascade recalculation ─────────────────────────────────────────────
          const { totalCost, inclusiveCostPerKg } = await recalculateContainerCosts(tx, companyId, resolvedContainerId);

          // ── 3. Update THIS daybook entry amount ──────────────────────────────────
          const entryCcy = newCurrencyCode || entry.currencyCode || "USD";
          const fx = resolveEntryFx(requestFx, entryCcy, entry.fxRateToUsd);
          const amtUsd = entryCcy === "USD" ? parsedAmount : parsedAmount.times(fx);
          const updatedMetaJson = JSON.stringify({ ...meta, containerId, sourceType });
          await tx
            .update(factoryDaybookEntries)
            .set({ amountCurrency: parsedAmount.toFixed(2), amountUsd: amtUsd.toFixed(2), metaJson: updatedMetaJson })
            .where(eq(factoryDaybookEntries.id, entryId));

          // ── 4. Sync OFFLOAD_RAW_STOCK daybook entry (total inclusive cost) ────────
          // This entry always shows the total cost of the container
          if (entry.txType !== "OFFLOAD_RAW_STOCK") {
            const [rawStockRow] = await tx
              .select({ id: factoryRawStock.id })
              .from(factoryRawStock)
              .where(
                and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, resolvedContainerId))
              );
            if (rawStockRow) {
              const containerCcy = container.currencyCode || "USD";
              const { fxRate: containerFx, looksSet: containerFxLooksSet } = resolveStoredFxRate(
                containerCcy,
                container.fxRateToUsd,
                (container as { fxRateConfirmed: boolean | undefined }).fxRateConfirmed
              );
              if (!containerFxLooksSet) throw new UnresolvedExchangeRateError(containerCcy);
              const totalCostExact = toMoney(totalCost);
              const totalUsd = containerCcy === "USD" ? totalCostExact : totalCostExact.times(toMoney(containerFx));
              // Rounded once to the cents the columns keep (a 4-place string was rounded twice).
              await tx
                .update(factoryDaybookEntries)
                .set({
                  amountCurrency: totalCostExact.toFixed(2),
                  amountUsd: totalUsd.toFixed(2),
                  description: `Offloaded container ${container.containerNumber}${supplierNarrationSuffix}: ${container.actualReceivedKg} kg at ${inclusiveCostPerKg.toFixed(4)}/kg (inclusive) [edited]`,
                })
                .where(
                  and(
                    eq(factoryDaybookEntries.companyId, companyId),
                    eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
                    eq(factoryDaybookEntries.referenceId, rawStockRow.id)
                  )
                );
            }
          }

          // ── 5. Audit record ───────────────────────────────────────────────────────
          await tx.insert(factoryDaybookEntryEdits).values({
            daybookEntryId: entryId,
            editedBy: userId,
            beforeJson,
            afterJson: JSON.stringify({ ...entry, amountCurrency: amountText }),
            reason: reason.trim(),
          });
        });

        // Return updated entry
        const [updated] = await db.select().from(factoryDaybookEntries).where(eq(factoryDaybookEntries.id, entryId));
        const [updatedContainer] = await db
          .select({
            id: factoryContainers.id,
            containerNumber: factoryContainers.containerNumber,
            finalPayableAmount: factoryContainers.finalPayableAmount,
            ratePerKgUsd: factoryContainers.ratePerKgUsd,
          })
          .from(factoryContainers)
          .where(eq(factoryContainers.id, containerId));

        res.json({
          entry: updated,
          container: updatedContainer,
          message: `Cost updated. New inclusive cost: ${updatedContainer?.ratePerKgUsd ?? "?"}/kg`,
        });
      } catch (error: unknown) {
        logger.error("Error in daybook cost-edit:", { error: error });
        const status = (error as { name?: string }).name === "UnresolvedExchangeRateError" ? 400 : 500;
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}
