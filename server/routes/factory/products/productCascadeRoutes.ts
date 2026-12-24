import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { cascadeEditError } from "./cascadeEditValidation";
import { inferBaleGrade } from "@shared/baleArticleCodes";
import { resolveGradePrefix } from "./cascadeGrade";
/**
 * factoryProductsRoutes: FactoryProductCascade endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { productWriteFailure } from "./productWriteHelpers";
import { logger } from "../../../lib/logger";
import { db, type DatabaseOrTransaction } from "../../../db";
import { editableProductBalesScope, syncLinkedBaleProductName } from "./syncLinkedBaleProductName";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { validateRequest } from "../../../lib/validateRequest";
import { cascadeUpdateInput } from "./factoryProductRouteSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerFactoryProductCascadeRoutes(app: Express) {
  app.post(
    "/api/factory/bale-products/:id/cascade-update",
    requireAuth,
    validateRequest(cascadeUpdateInput),
    async (req: Request, res: Response) => {
      try {
        const resolveCompany = () => resolveActiveCompanyId(req);
        const companyId = resolveCompany();
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
          return res.status(400).json({ message: "A valid product update is required" });
        }
        const {
          name,
          weightPerBaleKg,
          articleCode,
          description,
          categoryId,
          source,
          grade,
          productionPrice,
          sellingPrice,
          labelDesignColor,
        } = req.body;

        const [existing] = await db
          .select()
          .from(factoryBaleProducts)
          .where(and(eq(factoryBaleProducts.id, id), eq(factoryBaleProducts.companyId, companyId)));

        const checkExistingProduct = async () => {
          if (!existing) return { value: res.status(404).json({ message: "Product not found" }) };

          // A null/invalid name must never crash .trim() when a caller edits a price.
          if (name !== undefined && (typeof name !== "string" || !name.trim())) {
            return { value: res.status(400).json({ message: "Product name must be a non-empty string" }) };
          }
          if (name !== undefined && name.trim().toLowerCase() !== existing.name.toLowerCase()) {
            const [nameConflict] = await db
              .select({ id: factoryBaleProducts.id })
              .from(factoryBaleProducts)
              .where(
                and(
                  eq(factoryBaleProducts.companyId, companyId),
                  sql`LOWER(${factoryBaleProducts.name}) = LOWER(${name.trim()})`,
                  sql`${factoryBaleProducts.id} != ${id}`
                )
              );
            if (nameConflict) {
              return { value: res.status(400).json({ message: `A product named "${name.trim()}" already exists` }) };
            }
          }
          return null;
        };
        const checkExistingProductResult = await checkExistingProduct();
        if (checkExistingProductResult) return checkExistingProductResult.value;

        const existingGrade = inferBaleGrade(existing.articleCode);
        let nextArticleCode = articleCode;
        let generatedArticleCode = false;

        const handleGradeChange = async () => {
          if (grade !== undefined) {
            const targetPrefix = await resolveGradePrefix(companyId, grade);
            if (typeof grade !== "string" || !targetPrefix) {
              return {
                value: res.status(400).json({ message: "Valid grade is required (CREAM, #1, #2, #3, #4, Garbage)" }),
              };
            }

            const gradeChanged = grade !== existingGrade;
            const articleCodeWasManuallyChanged = articleCode !== undefined && articleCode !== existing.articleCode;

            // An explicitly supplied grade is a contract for the article-code
            // range too. Never accept a manually entered code whose prefix belongs
            // to another grade, even when the user selected the product's original
            // grade again.
            if (articleCodeWasManuallyChanged && !String(articleCode).startsWith(targetPrefix)) {
              return {
                value: res.status(400).json({
                  message: `Article code for grade ${grade} must start with ${targetPrefix}`,
                }),
              };
            }

            const needsGeneratedArticleCode = gradeChanged && !articleCodeWasManuallyChanged;

            // A grade change with an untouched article code gets a fresh unique
            // code in the new grade range. This keeps grade durable because the
            // product grade is encoded in its article-code prefix.
            if (needsGeneratedArticleCode) {
              const [maxResult] = await db
                .select({
                  maxNum: sql<number>`COALESCE(MAX(CAST(SUBSTRING(${factoryBaleProducts.articleCode} FROM 6) AS INTEGER)), 0)`,
                })
                .from(factoryBaleProducts)
                .where(
                  and(
                    eq(factoryBaleProducts.companyId, companyId),
                    sql`${factoryBaleProducts.articleCode} LIKE ${targetPrefix + "%"}`,
                    sql`SUBSTRING(${factoryBaleProducts.articleCode} FROM 6) ~ '^[0-9]+$'`
                  )
                );

              let nextNum = (maxResult?.maxNum || 0) + 1;
              let attempts = 0;
              const allocateLabelCode = async () => {
                while (attempts < 200) {
                  const candidate = `${targetPrefix}${String(nextNum).padStart(3, "0")}`;
                  const candidateCode = candidate
                    .replace(/[^a-zA-Z0-9]/g, "")
                    .toUpperCase()
                    .substring(0, 50);
                  const [articleConflict] = await db
                    .select({ id: factoryBaleProducts.id })
                    .from(factoryBaleProducts)
                    .where(
                      and(
                        eq(factoryBaleProducts.companyId, companyId),
                        eq(factoryBaleProducts.articleCode, candidate),
                        sql`${factoryBaleProducts.id} != ${id}`
                      )
                    );
                  const [codeConflict] = await db
                    .select({ id: factoryBaleProducts.id })
                    .from(factoryBaleProducts)
                    .where(
                      and(
                        eq(factoryBaleProducts.companyId, companyId),
                        eq(factoryBaleProducts.code, candidateCode),
                        sql`${factoryBaleProducts.id} != ${id}`
                      )
                    );
                  if (!articleConflict && !codeConflict) {
                    nextArticleCode = candidate;
                    generatedArticleCode = true;
                    break;
                  }
                  nextNum++;
                  attempts++;
                }
              };
              await allocateLabelCode();

              if (!generatedArticleCode) {
                return { value: res.status(409).json({ message: "A product with this article code already exists" }) };
              }
            }
          }
          return null;
        };
        const handleGradeChangeResult = await handleGradeChange();
        if (handleGradeChangeResult) return handleGradeChangeResult.value;

        // If article code is being changed, verify it isn't already taken by another product
        if (nextArticleCode !== undefined && nextArticleCode !== existing.articleCode) {
          const [conflict] = await db
            .select({ id: factoryBaleProducts.id })
            .from(factoryBaleProducts)
            .where(
              and(
                eq(factoryBaleProducts.companyId, companyId),
                eq(factoryBaleProducts.articleCode, nextArticleCode),
                sql`${factoryBaleProducts.id} != ${id}`
              )
            );
          if (conflict) {
            return res.status(400).json({ message: "A product with this article code already exists" });
          }
        }

        // Check price input before persisting; malformed values must not be silently converted to zero.
        const editError = cascadeEditError(
          productionPrice,
          sellingPrice,
          labelDesignColor,
          existing.labelDesignColor,
          req.user?.role || ""
        );
        if (editError) return res.status(editError.status).json({ message: editError.message });

        const buildProductFields = () => {
          const productUpdate: Partial<typeof factoryBaleProducts.$inferInsert> = { updatedAt: new Date() };
          if (name !== undefined) productUpdate.name = name;
          if (weightPerBaleKg !== undefined)
            productUpdate.weightPerBaleKg = weightPerBaleKg == null ? null : String(weightPerBaleKg);
          if (nextArticleCode !== undefined) productUpdate.articleCode = nextArticleCode;
          if (generatedArticleCode && nextArticleCode) {
            productUpdate.code = nextArticleCode
              .replace(/[^a-zA-Z0-9]/g, "")
              .toUpperCase()
              .substring(0, 50);
          }
          if (description !== undefined) productUpdate.description = description;
          if (categoryId !== undefined) productUpdate.categoryId = categoryId;
          if (source !== undefined) productUpdate.source = source || null;
          if (productionPrice !== undefined && productionPrice !== "")
            productUpdate.productionPrice = String(toMoney(productionPrice).toNumber());
          if (sellingPrice !== undefined && sellingPrice !== "")
            productUpdate.sellingPrice = String(toMoney(sellingPrice).toNumber());
          return productUpdate;
        };
        const prepareProductChange = () => {
          const productUpdate = buildProductFields();
          if (labelDesignColor !== undefined) productUpdate.labelDesignColor = labelDesignColor || null;
          return productUpdate;
        };
        const productUpdate = prepareProductChange();

        const buildBaleFields = () => {
          const baleUpdate: Partial<typeof factoryBales.$inferInsert> = {};
          if (name !== undefined && name !== existing.name) baleUpdate.productName = name;
          if (
            weightPerBaleKg !== undefined &&
            weightPerBaleKg !== null &&
            Number(weightPerBaleKg) !== (existing.weightPerBaleKg == null ? null : Number(existing.weightPerBaleKg))
          ) {
            baleUpdate.weightKg = String(weightPerBaleKg);
          }
          if (nextArticleCode !== undefined && nextArticleCode !== existing.articleCode)
            baleUpdate.articleCode = nextArticleCode;
          if (grade !== undefined && grade !== existingGrade) baleUpdate.grade = grade;
          return baleUpdate;
        };
        const baleUpdate = buildBaleFields();

        const apply = async (writer: DatabaseOrTransaction) => {
          const [updatedProduct] = await writer
            .update(factoryBaleProducts)
            .set(productUpdate)
            .where(and(eq(factoryBaleProducts.id, id), eq(factoryBaleProducts.companyId, companyId)))
            .returning();

          let balesUpdated = 0;
          if (Object.keys(baleUpdate).length > 0) {
            baleUpdate.updatedAt = new Date();
            const result = await writer
              .update(factoryBales)
              .set(baleUpdate)
              .where(editableProductBalesScope(id, companyId));
            balesUpdated = result.rowCount ?? 0;
          }

          return { product: updatedProduct, balesUpdated };
        };
        const saveCascade = async () => {
          const renamed = name !== undefined && name !== existing.name;
          return renamed
            ? await db.transaction(async (tx) => {
                const result = await apply(tx);
                await syncLinkedBaleProductName(tx, existing, name);
                return result;
              })
            : await apply(db);
        };
        res.json(await saveCascade());
      } catch (error: unknown) {
        logger.error("Error cascade updating bale product:", { error: error });
        const failure = productWriteFailure(error);
        res.status(failure.status).json(failure.body);
      }
    }
  );
}
