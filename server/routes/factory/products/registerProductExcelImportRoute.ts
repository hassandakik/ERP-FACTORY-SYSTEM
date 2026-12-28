import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { detectProductColumns, readArticleCode, readProductDetails, hasPositivePrice } from "./productImportRow";
// Extracted from ./productImportRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { errorStatus, getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { readUploadedWorkbook, sheetRowsAsArrays, sheetRowsAsObjects } from "../../../lib/uploadedWorkbook";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";

import { factoryBaleProducts, factoryCategories } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { emptyBody, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { factoryProductSpreadsheetUpload } from "./factoryProductSpreadsheetUpload";
import { isProductSourceOnlyRow, readProductSource } from "@shared/factoryProductSource";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { correctProductFactoryBales } from "../../../services/factory/factory-stock-writes/factoryBaleDetailWrites";

const productImportExcelInput = { body: emptyBody } satisfies RequestSchemas;

export function registerProductExcelImportRoute(app: Express) {
  app.post(
    "/api/factory/bale-products/import-excel",
    requireAuth,
    factoryProductSpreadsheetUpload,
    validateRequest(productImportExcelInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const workbook = await readUploadedWorkbook(req.file.buffer, { file: req.file });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.sheets.get(sheetName);
        const rows = sheetRowsAsObjects(sheet);
        const headers = sheetRowsAsArrays(sheet)[0] ?? [];
        const sourceHeader = headers.find((header) => String(header).trim().toLowerCase() === "source");
        let sourcesUpdated = 0;
        let skippedUnknownSourceCodes = 0;
        let skippedBlankSources = 0;

        let created = 0;
        let updated = 0;
        let categoriesCreated = 0;
        let pricesUpdated = 0;
        let skippedNoArticleCode = 0;

        // Detect column names from the first row for feedback

        const { detectedArticleCodeCol, detectedProductionPriceCol, detectedSellingPriceCol } =
          detectProductColumns(rows);
        const categoryCache = new Map<string, number>();
        const existingCategories = await db
          .select()
          .from(factoryCategories)
          .where(eq(factoryCategories.companyId, companyId));
        const updateCategoryCache = () => {
          for (const cat of existingCategories) {
            categoryCache.set(cat.name.toLowerCase(), cat.id);
          }
        };
        updateCategoryCache();

        for (const row of rows) {
          const sourceOnly = isProductSourceOnlyRow(row, sourceHeader !== undefined);

          const articleCode = readArticleCode(row, sourceOnly);
          if (!articleCode) {
            skippedNoArticleCode++;
            continue;
          }

          const source = readProductSource(row);
          // A Source-only update must never create products or change names, prices, or stock.
          if (sourceOnly) {
            const result = await updateProductSource(companyId, articleCode, source);
            const applyResultBlank = () => {
              if (result === "blank") skippedBlankSources++;
              else if (result === "unknown") skippedUnknownSourceCodes++;
              else {
                updated++;
                sourcesUpdated++;
              }
            };
            applyResultBlank();
            continue;
          }
          const details = readProductDetails(row, articleCode);
          const { categoryName } = details;
          let categoryId: number | null = null;
          if (categoryName) {
            const cachedId = categoryCache.get(categoryName.toLowerCase());
            if (cachedId) {
              categoryId = cachedId;
            } else {
              const [newCat] = await db.insert(factoryCategories).values({ companyId, name: categoryName }).returning();
              categoryId = newCat.id;
              categoryCache.set(categoryName.toLowerCase(), newCat.id);
              categoriesCreated++;
            }
          }
          const priceUpdated = hasPositivePrice(details);
          const result = await saveImportedProduct({ companyId, articleCode, categoryId, source, details });
          const applyResultCreated = () => {
            if (result === "created") created++;
            else updated++;
          };
          applyResultCreated();
          const applyPriceUpdated = () => {
            if (priceUpdated) pricesUpdated++;
          };
          applyPriceUpdated();
          const applySource = () => {
            if (source !== undefined) sourcesUpdated++;
          };
          applySource();
        }
        const buildCreatedUpdatedCategoriesCreatedResponse = () => ({
          created,
          updated,
          categoriesCreated,
          pricesUpdated,
          skippedNoArticleCode,
          ...(sourceHeader !== undefined ? { sourcesUpdated, skippedUnknownSourceCodes, skippedBlankSources } : {}),
          detectedColumns: {
            articleCode: detectedArticleCodeCol,
            productionPrice: detectedProductionPriceCol,
            sellingPrice: detectedSellingPriceCol,
            ...(sourceHeader !== undefined ? { source: String(sourceHeader) } : {}),
          },
        });
        res.json(buildCreatedUpdatedCategoriesCreatedResponse());
      } catch (innerError: unknown) {
        logger.error("Error processing Excel import:", { error: innerError });
        res.status(errorStatus(innerError)).json({ message: getErrorMessage(innerError) });
      }
    }
  );
}

async function updateProductSource(
  companyId: number,
  articleCode: string,
  source: ReturnType<typeof readProductSource>
) {
  if (source === undefined) return "blank";
  const existing = await findImportedProduct(companyId, articleCode);

  if (!existing || existing.deletedAt) return "unknown";
  await db
    .update(factoryBaleProducts)
    .set({ source, updatedAt: new Date() })
    .where(and(eq(factoryBaleProducts.id, existing.id), eq(factoryBaleProducts.companyId, companyId)));

  return "updated";
}

async function saveImportedProduct({
  companyId,
  articleCode,
  categoryId,
  source,
  details,
}: {
  companyId: number;
  articleCode: string;
  categoryId: number | null;
  source: ReturnType<typeof readProductSource>;
  details: ReturnType<typeof readProductDetails>;
}) {
  const { name, description, weightPerBaleKg, sellingPrice, productionPrice } = details;
  const optionalFields = {
    ...(source !== undefined ? { source } : {}),
    ...(sellingPrice !== null ? { sellingPrice } : {}),
    ...(productionPrice !== null ? { productionPrice } : {}),
  };
  const code = productCode(articleCode);
  const existing = await findImportedProduct(companyId, articleCode);
  if (existing) {
    await db
      .update(factoryBaleProducts)
      .set({
        name,
        description,
        weightPerBaleKg: weightPerBaleKg ? String(weightPerBaleKg) : existing.weightPerBaleKg,
        categoryId: categoryId || existing.categoryId,
        ...optionalFields,
        updatedAt: new Date(),
      })
      .where(eq(factoryBaleProducts.id, existing.id));
    await correctProductFactoryBales(
      db,
      { companyId, productId: existing.id },
      { productName: name },
      { includeInvoiced: true }
    );

    return "updated";
  }
  await db.insert(factoryBaleProducts).values({
    companyId,
    code,
    articleCode,
    name,
    description,
    weightPerBaleKg: weightPerBaleKg ? String(weightPerBaleKg) : null,
    categoryId,
    ...optionalFields,
  });

  return "created";
}

function productCode(articleCode: string) {
  return articleCode
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .substring(0, 50);
}
async function findImportedProduct(companyId: number, articleCode: string) {
  const code = productCode(articleCode);
  let [existing] = await db
    .select()
    .from(factoryBaleProducts)
    .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.articleCode, articleCode)));

  if (!existing) {
    [existing] = await db
      .select()
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.code, code)));
  }

  return existing;
}
