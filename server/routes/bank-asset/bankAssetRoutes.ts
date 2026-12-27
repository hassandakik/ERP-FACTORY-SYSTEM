import { RequestRefusal } from "../../lib/requestRefusal";
import type { Request as HttpRequest } from "express";
import type { Express } from "express";
import { errorStatus, getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { validateRequest } from "../../lib/validateRequest";
import { createHash } from "crypto";

import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { spreadsheetUpload } from "../helpers/_helpers";

import { readExcel, sheetToJson } from "../../excelHelper";
import { parsePoImportSheetRows } from "../import/poImportExcelParser";
import { parseFactoryTripPoIdentity } from "../../services/import/factoryDispatchPoImportGuard";
import {
  FactoryTripPoReceiptError,
  inspectFactoryTripPoReceipt,
} from "../../services/import/factoryDispatchPoImportReceipt";

import { registerFixedAssetRoutes } from "./registerFixedAssetRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { deleteFixedAssetInput, poImportParseInput } from "../../services/bank-asset/fixedAssetRules";
import { deleteFixedAsset } from "../../services/bank-asset/deleteFixedAsset";

export function registerBankAssetRoutes(app: Express) {
  registerFixedAssetRoutes(app);

  // Phase 19 (B), PE7: Admin or Owner; a soft delete (the row stays, with its
  // code, for the history), refused while the asset has an opening or any
  // voucher line (live or deleted voucher), audited in the same transaction.
  // It was sign-in only and a hard delete with no audit.
  app.delete(
    "/api/fixed-assets/:id",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(deleteFixedAssetInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseInt(req.params.id);
        if (isNaN(id)) return res.status(400).json({ message: "Invalid asset ID" });

        const outcome = await deleteFixedAsset({
          id,
          companyId,
          userId: getSessionUserId(req),
          sessionUsername: req.session.username,
        });
        res.status(outcome.status).json(outcome.body);
      } catch (error: unknown) {
        res.status(errorStatus(error, 500)).json({ message: getErrorMessage(error) });
      }
    }
  );

  // PO Import - Parse and Preview Excel
  app.post(
    "/api/po-import/parse",
    requireAuth,
    spreadsheetUpload.single("file"),
    validateRequest(poImportParseInput),
    async (req, res) => {
      try {
        const { companyId, file, rawData, fileHash, parsed } = await preparePurchaseOrderImport(req);
        const preview = parsed.preview;

        // Exact Factory dispatch PO identities are checked at the very first
        // upload stage. Changing file names or one worksheet value never
        // sidesteps a previously recorded truck import receipt.
        for (const candidate of preview) {
          const origin = parseFactoryTripPoIdentity(
            candidate.containerNumber,
            candidate.items.map((i) => i.poNumber)
          );
          if (origin.errors.length) {
            return res.status(400).json({ code: "FD_PO_IDENTITY_INVALID", message: origin.errors.join(" ") });
          }
          if (origin.identity) {
            if (preview.length !== 1) {
              return res.status(400).json({
                code: "FD_PO_ONE_TRIP_PER_FILE",
                message: "One Factory dispatch truck must be imported in its own ERP PO Excel file.",
              });
            }
            const existing = await inspectFactoryTripPoReceipt(companyId, origin.identity);
            if (existing) {
              return res.status(409).json({
                code: "FD_PO_DUPLICATE",
                message:
                  existing.status === "IMPORTED"
                    ? "This Factory dispatch truck was already imported into ERP; a renamed Excel file is not a new purchase."
                    : "A previous Factory dispatch PO import needs reconciliation before this truck can be retried.",
              });
            }
          }
        }

        res.json({
          fileHash,
          fileName: file.originalname,
          rowCount: rawData.length,
          preview,
        });
      } catch (error: unknown) {
        return sendImportError(res, error);
      }
    }
  );

  // PO Import - Validate data before import
}

async function preparePurchaseOrderImport(req: HttpRequest) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    throw new RequestRefusal(400, { message: "No company selected" });
  }

  if (!req.file) {
    throw new RequestRefusal(400, { message: "No file uploaded" });
  }

  const workbook = await readExcel(req.file.buffer);
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData = sheetToJson(worksheet);

  if (rawData.length === 0) {
    throw new RequestRefusal(400, { message: "Excel file is empty" });
  }

  // Calculate file hash for idempotency
  const fileHash = createHash("md5").update(req.file.buffer).digest("hex");

  // Check if file already imported
  const existingImport = await storage.getImportLogByHash(fileHash);
  if (existingImport) {
    throw new RequestRefusal(400, {
      message: "This file has already been imported",
      importedAt: existingImport.createdAt,
      containerId: existingImport.containerId,
    });
  }

  // Parse and structure the data. The sheet reader is shared with the
  // Supplier Partner Excel import, so both company types read the same file
  // the same way.
  const parsed = await parsePoImportSheetRows(rawData, {
    getStockItemByCodeOrAlias: (codeOrAlias) => storage.getStockItemByCodeOrAlias(codeOrAlias, companyId),
    allStockItems: await storage.getAllStockItems(companyId),
  });

  // Basic structural errors only (validation of item existence happens in validate step)
  if (!parsed.ok) {
    if (parsed.kind === "row-errors") {
      throw new RequestRefusal(400, { message: "Validation errors", errors: parsed.errors });
    }
    throw new RequestRefusal(400, { message: "No valid item rows found" });
  }
  return { companyId, file: req.file, rawData, fileHash, parsed };
}

function sendImportError(res: import("express").Response, error: unknown) {
  if (error instanceof RequestRefusal) return res.status(error.status).json(error.body);
  if (error instanceof FactoryTripPoReceiptError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  logger.error("PO Import parse error:", { error: error });
  sendHttpError(res, error);
}
