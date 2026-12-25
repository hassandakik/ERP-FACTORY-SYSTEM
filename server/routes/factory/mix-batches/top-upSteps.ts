// Extracted from ./top-up.ts
import type { Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { factoryMixBatches } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { mixKilograms } from "../../../services/factory/mixLifecycle";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** One persisted mix-batch source row, collected while the sources are drawn down. */
export type TopUpSourceRecord = {
  supplierId?: number;
  containerId?: number;
  sourceBatchId?: number;
  adjustmentBacked?: boolean;
  supplierAdvance?: boolean;
  weightKg: string;
  costPerKg: string;
  totalCost: string;
};

/** Request checks and the pre-transaction audit snapshot. */
export async function topUpMixBatchStep1(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const id = parseId(req.params.id);

  if (id === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(id)) return { done: true as const, value: res.status(400).json({ message: "Invalid batch ID" }) };

  const { supplierSources = [], sources = [], batchSources = [], txDate } = req.body;
  const hasAnySources = supplierSources.length > 0 || sources.length > 0 || batchSources.length > 0;
  if (!hasAnySources) {
    return { done: true as const, value: res.status(400).json({ message: "At least one source is required" }) };
  }

  if (batchSources.some((source: { sourceBatchId?: unknown }) => Number(source.sourceBatchId) === id)) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "A mix batch cannot be topped up from itself" }),
    };
  }

  // Source weights are read the way parseFloat reads them; one that does not
  // parse would otherwise reach usedKg as NaN.
  const allSources: Array<{ weightKg?: unknown }> = [...supplierSources, ...sources, ...batchSources];
  if (
    allSources.some((source) => {
      try {
        mixKilograms(source.weightKg, "Source kg");
        return false;
      } catch {
        return true;
      }
    })
  ) {
    return {
      done: true as const,
      value: res.status(400).json({
        code: "MIX_BATCH_LIFECYCLE_REFUSED",
        message: "Source kg must be positive with no more than 3 decimal places.",
      }),
    };
  }
  const weightOf = (source: { weightKg?: unknown }) => mixKilograms(source.weightKg, "Source kg");

  // Capture old values before the transaction for the audit log.
  const [batchBeforeTopup] = await db
    .select({
      batchCode: factoryMixBatches.batchCode,
      name: factoryMixBatches.name,
      totalWeightKg: factoryMixBatches.totalWeightKg,
      totalCost: factoryMixBatches.totalCost,
    })
    .from(factoryMixBatches)
    .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)));

  return {
    done: false as const,
    companyId,
    id,
    supplierSources,
    sources,
    batchSources,
    txDate,
    weightOf,
    batchBeforeTopup,
  };
}

export type TopUpInput = Extract<Awaited<ReturnType<typeof topUpMixBatchStep1>>, { done: false }>;
