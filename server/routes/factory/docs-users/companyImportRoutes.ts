/**
 * factoryDocsUsersRoutes: FactoryCompanyImport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { FILE_SIZE_LIMITS } from "@shared/fileSizePolicy";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { sendStockImportRefusal } from "../../../services/factory/stockImportPolicy";
import { vouchers } from "@shared/schema";
import { writeAuditEvent } from "../../../services/audit/auditService";
import { companyImportRoutesStep } from "./companyImportRoutesStep";
import { importCompanyMasterDataTx } from "./importCompanyMasterDataTx";
import { importCompanyTransactionDataTx } from "./importCompanyTransactionDataTx";
import { voidAsync } from "@shared/voidAsync";
import {
  adminOrOwner,
  companyImportInput,
  readUploadError,
  importCustomerOrderTables,
  importVoucherEntriesAndSnapshots,
} from "../../../services/factory/docs-users/companyImportData";

export function registerFactoryCompanyImportRoutes(app: Express) {
  app.post(
    "/api/factory/import-company-data",
    requireAuth,
    adminOrOwner,
    validateRequest(companyImportInput),
    async (req: Request, res: Response) => {
      try {
        const multer = (await import("multer")).default;
        const upload = multer({
          storage: multer.memoryStorage(),
          limits: { fileSize: FILE_SIZE_LIMITS.privilegedSpreadsheetImport, files: 1 },
        });

        upload.single("file")(
          req,
          res,
          voidAsync(async (err?: unknown) => {
            if (err) {
              const uploadError = readUploadError(err);
              return res.status(uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
                code: uploadError.code === "LIMIT_FILE_SIZE" ? "UPLOAD_FILE_TOO_LARGE" : "INVALID_UPLOAD",
                message:
                  uploadError.code === "LIMIT_FILE_SIZE"
                    ? "Company data import exceeds the 100 MB administrator limit"
                    : "File upload error: " + String(uploadError.message),
              });
            }
            if (!req.file) return res.status(400).json({ message: "No file uploaded" });

            try {
              const importContext = await companyImportRoutesStep({ req, res });
              if (importContext.done) return importContext.value;
              const { t, fixDates, targetCompanyId, makeUniqueCode, remap, summary, payload, r } = importContext;

              await db.transaction(async (tx) => {
                const masterDataImport = await importCompanyMasterDataTx({ tx, importContext, r });
                const { insertAndMap } = masterDataImport;
                await importCompanyTransactionDataTx({ importContext, masterDataImport });

                await importCustomerOrderTables({ t, insertAndMap });

                if (t.vouchers?.length) {
                  for (const row of t.vouchers) {
                    const oldId = row.id;
                    const rec = fixDates({ ...row });
                    delete rec.id;
                    rec.companyId = targetCompanyId;
                    rec.locationId = r("locations", rec.locationId as number | null | undefined);
                    rec.voucherNumber = await makeUniqueCode(
                      tx,
                      vouchers,
                      vouchers.voucherNumber,
                      String(rec.voucherNumber)
                    );
                    const [inserted] = await tx
                      .insert(vouchers)
                      .values(rec as typeof vouchers.$inferInsert)
                      .returning({ id: vouchers.id });
                    if (inserted && oldId != null) remap["vouchers"].set(oldId, inserted.id);
                  }
                  summary["vouchers"] = t.vouchers.length;
                  importContext.totalRecords += t.vouchers.length;
                }

                await importVoucherEntriesAndSnapshots({ t, insertAndMap });
                // Audited inside the import transaction (wave 12): no audit row, no import.
                await writeAuditEvent(
                  {
                    userId: req.session.userId,
                    username: req.session.username || "unknown",
                    companyId: targetCompanyId,
                    action: "import",
                    tableName: "companies",
                    recordId: targetCompanyId,
                    recordIdentifier: "company-data-import",
                    changes: {
                      sourceCompanyId: { new: payload.sourceCompanyId },
                      fileName: { new: req.file?.originalname ?? null },
                      totalRecords: { new: importContext.totalRecords },
                      tables: { new: summary },
                    },
                  },
                  tx
                );
              });

              const { totalRecords } = importContext;
              res.json({
                success: true,
                message: `Successfully imported ${totalRecords} records across ${Object.keys(summary).length} tables`,
                totalRecords,
                details: summary,
              });
            } catch (importError: unknown) {
              if (sendStockImportRefusal(res, importError)) return;
              logger.error("Import company data error:", { error: importError });
              sendHttpError(res, importError);
            }
          })
        );
      } catch (error: unknown) {
        logger.error("Import company data error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
