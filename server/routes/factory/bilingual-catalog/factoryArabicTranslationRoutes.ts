import { sendWorkbookBytes } from "../../../excelHelper";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { db } from "../../../db";
import { logger } from "../../../lib/logger";
import { requireActionAccess, requireExportAccess } from "../../../lib/permissionMiddleware";
import {
  createArabicTranslationErrorWorkbook,
  createArabicTranslationTemplate,
} from "../../../services/factory-arabic-translation-workbook/factoryArabicTranslationWorkbook";
import {
  uploadArabicWorkbook,
  getFactoryCompanyId,
  getUpload,
  sendRouteError,
} from "./factoryArabicTranslationRoutesHelpers";
import {
  TranslationRouteError,
  getImportMode,
  loadCatalog,
  previewForResponse,
  buildPreview,
} from "../../../services/factory/bilingual-catalog/factoryArabicTranslationHelpers";
import { validateRequest } from "../../../lib/validateRequest";
import { workbookPreviewInput, workbookApplyInput } from "./factoryArabicTranslationRoutesParts";
import { applyArabicTranslationImport, type ArabicTranslationApplyInput } from "./factoryArabicTranslationApply";

export function registerFactoryArabicTranslationRoutes(app: Express) {
  app.get(
    "/api/factory/bale-products/arabic-import/capabilities/import",
    requireAuth,
    requireActionAccess("act_import_data"),
    (_req, res) => res.json({ allowed: true })
  );

  app.get(
    "/api/factory/bale-products/arabic-import/capabilities/export",
    requireAuth,
    requireActionAccess("act_import_data"),
    requireExportAccess("exp_excel"),
    (_req, res) => res.json({ allowed: true })
  );

  app.get(
    "/api/factory/bale-products/arabic-template",
    requireAuth,
    requireActionAccess("act_import_data"),
    requireExportAccess("exp_excel"),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) {
          throw new TranslationRouteError(403, "Factory company access required");
        }
        const workbook = await createArabicTranslationTemplate(await loadCatalog(companyId));
        return sendWorkbookBytes(res, workbook, "factory-arabic-names-template.xlsx");
      } catch (error) {
        logger.error("Failed to export Factory Arabic translation template", {
          error,
        });
        return sendRouteError(res, error);
      }
    }
  );

  app.post(
    "/api/factory/bale-products/arabic-import/preview",
    requireAuth,
    requireActionAccess("act_import_data"),
    uploadArabicWorkbook,
    validateRequest(workbookPreviewInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) {
          throw new TranslationRouteError(403, "Factory company access required");
        }
        const { buffer } = getUpload(req);
        const preview = await buildPreview({
          companyId,
          buffer,
          mode: getImportMode((req.body as Record<string, unknown> | undefined)?.mode),
        });
        return res.json(previewForResponse(preview));
      } catch (error) {
        return sendRouteError(res, error);
      }
    }
  );

  app.post(
    "/api/factory/bale-products/arabic-import/errors",
    requireAuth,
    requireActionAccess("act_import_data"),
    requireExportAccess("exp_excel"),
    uploadArabicWorkbook,
    validateRequest(workbookPreviewInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) {
          throw new TranslationRouteError(403, "Factory company access required");
        }
        const { buffer } = getUpload(req);
        const preview = await buildPreview({
          companyId,
          buffer,
          mode: getImportMode((req.body as Record<string, unknown> | undefined)?.mode),
        });
        return sendWorkbookBytes(
          res,
          await createArabicTranslationErrorWorkbook(preview),
          "factory-arabic-import-errors.xlsx"
        );
      } catch (error) {
        return sendRouteError(res, error);
      }
    }
  );

  app.post(
    "/api/factory/bale-products/arabic-import/apply",
    requireAuth,
    requireActionAccess("act_import_data"),
    uploadArabicWorkbook,
    validateRequest(workbookApplyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) {
          throw new TranslationRouteError(403, "Factory company access required");
        }
        const { buffer, fileName } = getUpload(req);
        const body = (req.body ?? {}) as Record<string, unknown>;
        const mode = getImportMode(body.mode);
        const suppliedPreviewToken = typeof body.previewToken === "string" ? body.previewToken.trim() : "";
        if (!suppliedPreviewToken) {
          throw new TranslationRouteError(400, "Preview the workbook before applying it");
        }

        const applyInput: ArabicTranslationApplyInput = {
          companyId,
          buffer,
          fileName,
          mode,
          suppliedPreviewToken,
          session: req.session,
        };
        const result = await db.transaction(async (tx) => applyArabicTranslationImport(tx, applyInput), {
          isolationLevel: "serializable",
        });

        logger.info("Factory Arabic translation import applied", result);
        return res.json(result);
      } catch (error) {
        logger.error("Failed to apply Factory Arabic translation import", {
          error,
        });
        return sendRouteError(res, error);
      }
    }
  );
}
