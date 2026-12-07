import type { Request, Response } from "express";
import { computeNetPositionFigures } from "./computeNetPositionFigures";
import { createNetPositionWorkbook } from "./createNetPositionWorkbook";
import { readAccountDisplayLayout } from "../../services/accounting/readAccountDisplayLayout";
import { logger } from "../../lib/logger";

export async function buildNetPositionExcel(req: Request, res: Response) {
  const figures = await computeNetPositionFigures(req, res);
  if (figures.done) return figures.value;
  // Grouping is presentation-only, and always reads the already authorized company.
  const notes: string[] = [];
  const layout = await readAccountDisplayLayout(figures.companyId).catch((error: unknown) => {
    logger.error("[NetPositionExcel] account display layout unavailable:", { error });
    notes.push("Saved account grouping unavailable; standard account categories are shown.");
    return [];
  });
  const wb = await createNetPositionWorkbook(figures, layout, notes);
  return { done: false as const, companyId: figures.companyId, wb };
}
