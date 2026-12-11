// Extracted from ./registerSpContainerImportValidateRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { desc, eq } from "drizzle-orm";
import { spContainerLines, spContainers } from "@shared/schema";
import { parseNum, requireSpCompany } from "../spHelpers";
import { sendVoucherCorrectionRefusal } from "../../../services/factory/factoryVoucherCorrection";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";

export function registerSpContainerListRoutes(app: Express) {
  app.get("/api/sp/containers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const containers = await db
        .select()
        .from(spContainers)
        .where(eq(spContainers.companyId, companyId))
        .orderBy(desc(spContainers.createdAt));

      const lines = await db.select().from(spContainerLines).where(eq(spContainerLines.companyId, companyId));

      const result = containers.map((c) => ({
        ...c,
        lines: lines.filter((l) => l.containerId === c.id),
        totalQty: lines.filter((l) => l.containerId === c.id).reduce((s, l) => s + parseNum(l.qty), 0),
      }));

      res.json(result);
    } catch (error: unknown) {
      if (sendVoucherCorrectionRefusal(res, error)) return;
      if (error instanceof PostingValidationError)
        return res.status(400).json({ code: error.code, message: error.message });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
