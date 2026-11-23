import type { Express, Request, Response } from "express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { factoryBaleProducts, factoryCategories } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { requireActionAccess, requireExportAccess } from "../../lib/permissionMiddleware";
import { writeAuditEvent } from "../../services/audit/auditService";
import {
  createArabicTranslationErrorWorkbook,
  createArabicTranslationTemplate,
} from "../../services/factoryArabicTranslationWorkbook";
import {
  TranslationRouteError,
  uploadArabicWorkbook,
  getFactoryCompanyId,
  getImportMode,
  getUpload,
  loadCatalog,
  previewSummary,
  previewForResponse,
  auditSafeIdList,
  buildPreview,
  sendWorkbook,
  sendRouteError,
} from "./factoryArabicTranslationRoutesHelpers";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

// Multipart form fields (client/src/components/FactoryArabicTranslationActions.tsx createFormData).
const workbookPreviewInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ mode: z.string().optional() })]),
} satisfies RequestSchemas;
const workbookApplyInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ mode: z.string().optional(), previewToken: z.string().optional() })]),
} satisfies RequestSchemas;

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
        return sendWorkbook(res, workbook, "factory-arabic-names-template.xlsx");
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
        return sendWorkbook(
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

        const result = await db.transaction(
          async (tx) => {
            await tx.execute(sql`
              SELECT id
              FROM factory_bale_products
              WHERE company_id = ${companyId} AND deleted_at IS NULL
              ORDER BY id
              FOR UPDATE
            `);
            await tx.execute(sql`
              SELECT id
              FROM factory_categories
              WHERE company_id = ${companyId} AND deleted_at IS NULL
              ORDER BY id
              FOR UPDATE
            `);

            const preview = await buildPreview({
              companyId,
              buffer,
              mode,
              executor: tx as unknown as Pick<typeof db, "select">,
            });

            if (preview.previewToken !== suppliedPreviewToken) {
              throw new TranslationRouteError(
                409,
                "The workbook or catalog changed after preview. Preview it again before applying.",
                { preview: previewForResponse(preview) }
              );
            }
            if (preview.blocked) {
              throw new TranslationRouteError(
                409,
                "Import is blocked by duplicate codes, ambiguous catalog codes, or category conflicts",
                { preview: previewForResponse(preview) }
              );
            }

            const changedProductIds: number[] = [];
            const changedCategoryIds: number[] = [];
            const categoryTargets = new Map<number, string>();

            for (const row of preview.rows) {
              if (row.status !== "update" || !row.productId) continue;

              const productChanges: {
                nameAr?: string;
                descriptionAr?: string;
                updatedAt: Date;
              } = { updatedAt: new Date() };
              if (row.changes.productNameAr && row.targetProductNameAr) {
                productChanges.nameAr = row.targetProductNameAr;
              }
              if (row.changes.descriptionAr && row.targetDescriptionAr) {
                productChanges.descriptionAr = row.targetDescriptionAr;
              }

              if (row.changes.productNameAr || row.changes.descriptionAr) {
                const [updatedProduct] = await tx
                  .update(factoryBaleProducts)
                  .set(productChanges)
                  .where(
                    and(
                      eq(factoryBaleProducts.id, row.productId),
                      eq(factoryBaleProducts.companyId, companyId),
                      isNull(factoryBaleProducts.deletedAt)
                    )
                  )
                  .returning({ id: factoryBaleProducts.id });
                if (!updatedProduct) {
                  throw new TranslationRouteError(
                    409,
                    `Product ${row.productId} changed during import. Preview again.`
                  );
                }
                changedProductIds.push(updatedProduct.id);
              }

              if (row.categoryId && row.changes.categoryNameAr && row.targetCategoryNameAr) {
                categoryTargets.set(row.categoryId, row.targetCategoryNameAr);
              }
            }

            for (const [categoryId, nameAr] of categoryTargets) {
              const [updatedCategory] = await tx
                .update(factoryCategories)
                .set({ nameAr, updatedAt: new Date() })
                .where(
                  and(
                    eq(factoryCategories.id, categoryId),
                    eq(factoryCategories.companyId, companyId),
                    isNull(factoryCategories.deletedAt)
                  )
                )
                .returning({ id: factoryCategories.id });
              if (!updatedCategory) {
                throw new TranslationRouteError(409, `Category ${categoryId} changed during import. Preview again.`);
              }
              changedCategoryIds.push(updatedCategory.id);
            }

            const uniqueProductIds = [...new Set(changedProductIds)];
            const uniqueCategoryIds = [...new Set(changedCategoryIds)];
            const summary = {
              fileName,
              mode,
              workbookSha256: preview.workbookSha256,
              previewToken: preview.previewToken,
              ...previewSummary(preview),
              changedProductIds: uniqueProductIds,
              changedCategoryIds: uniqueCategoryIds,
              appliedByUserId: String(req.session.userId),
              companyId,
            };
            const auditSummary = {
              ...summary,
              changedProductIds: auditSafeIdList(uniqueProductIds),
              changedCategoryIds: auditSafeIdList(uniqueCategoryIds),
            };

            await writeAuditEvent(
              {
                userId: String(req.session.userId ?? ""),
                username: String(req.session.username ?? req.session.userId ?? "unknown"),
                companyId,
                action: "import",
                tableName: "factory_bale_products",
                recordIdentifier: fileName,
                changes: {
                  arabicTranslationImport: { new: auditSummary },
                },
              },
              tx
            );

            return summary;
          },
          { isolationLevel: "serializable" }
        );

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
