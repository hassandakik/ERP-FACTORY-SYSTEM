// Extracted from ./create.ts
import type { Request, Response } from "express";
import { mixKilograms } from "../../../services/factory/mixLifecycle";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function parseMixBatchCreateRequest(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const {
    supplierSources = [],
    onHandOnly = false,
    openingBatchId,
    name,
    notes,
    sources = [],
    batchSources = [],
    operatorUser,
    batchDate,
  } = req.body;

  const hasSupplierSources = supplierSources.length > 0;
  const hasOpeningBatch = openingBatchId && openingBatchId !== "none";
  const hasLegacySources = sources.length > 0 || batchSources.length > 0;

  if (!hasSupplierSources && !hasOpeningBatch && !hasLegacySources) {
    return { done: true as const, value: res.status(400).json({ message: "At least one source is required" }) };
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
  return {
    done: false as const,
    companyId,
    supplierSources,
    openingBatchId,
    onHandOnly: onHandOnly === true,
    name,
    notes,
    sources,
    batchSources,
    operatorUser,
    batchDate,
    hasOpeningBatch,
    weightOf,
  };
}
