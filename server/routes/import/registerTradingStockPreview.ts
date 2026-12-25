// Extracted from ./intercompany-container-trading.ts
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { HttpError } from "../../lib/httpError";
import { logger } from "../../lib/logger";
import { upload } from "../helpers/_helpers";
import { previewDestinationStock } from "../../services/intercompany/destinationStockPreview";
import { StockMappingError } from "../../services/intercompany/destinationStockMapping";
import { parseIntercompanyWorkbook, TradingImportError } from "../../services/intercompany/containerTradingImport";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

const stockPreviewInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      selections: z.string().optional(),
      externalSupplierId: z.string().regex(/^\d+$/).optional(),
    })
    .optional(),
} satisfies RequestSchemas;

export const importInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      externalSupplierId: z.string().optional(),
      importDate: z.string().optional(),
      selections: z.string().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

export function sendError(res: import("express").Response, error: unknown) {
  if (error instanceof StockMappingError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error instanceof TradingImportError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error instanceof HttpError) {
    return res.status(error.statusCode).json({ code: "INTERCOMPANY_IMPORT_INVALID", message: error.message });
  }
  if (error instanceof z.ZodError) {
    return res.status(400).json({
      code: "INTERCOMPANY_INVALID_INPUT",
      message: error.issues.map((i) => i.message).join("; "),
    });
  }
  logger.error("Intercompany container trading error", { error });
  return res.status(500).json({
    code: "INTERCOMPANY_INTERNAL_ERROR",
    message: "Container trading could not be completed. No partial import was committed.",
  });
}

export function companyFromSession(req: import("express").Request) {
  const companyId = Number(req.session.currentCompanyId);
  const userId = req.session.userId;
  const role = req.session.currentRole ?? "";
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !userId) {
    throw new TradingImportError(403, "Choose the Properties company and sign in first");
  }
  return { companyId, userId, role };
}

export function registerTradingStockPreview(app: Express) {
  app.post(
    "/api/intercompany-container-trading/stock-preview",
    requireAuth,
    requireRole("Owner", "Developer", "Admin"),
    upload.single("file"),
    validateRequest(stockPreviewInput),
    async (req, res) => {
      try {
        const { companyId, userId, role } = companyFromSession(req);
        if (!req.file) throw new TradingImportError(400, "Select the original Excel workbook");
        let raw: unknown;
        try {
          raw = JSON.parse(String(req.body?.selections ?? "null"));
        } catch {
          throw new TradingImportError(400, "Invalid stock preview destination selections");
        }
        const selections = z
          .array(
            z.object({
              containerNumber: z.string().trim().min(1).max(100),
              destinationCompanyId: z.number().int().positive(),
            })
          )
          .min(1)
          .max(100)
          .parse(raw);
        const preview = await parseIntercompanyWorkbook(req.file.buffer, req.file.originalname, companyId);
        return res.json(
          await previewDestinationStock({
            sourceCompanyId: companyId,
            userId,
            role,
            externalSupplierId:
              req.body?.externalSupplierId === undefined
                ? undefined
                : z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(req.body.externalSupplierId),
            preview,
            selections,
          })
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
}
