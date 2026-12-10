// Extracted from ./factoryArabicTranslationRoutes.ts (the serializable apply transaction of the Arabic import).
import type { Request } from "express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { factoryBaleProducts, factoryCategories } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { writeAuditEvent } from "../../../services/audit/auditService";
import type {
  TranslationImportMode,
  TranslationPreviewEnvelope,
} from "../../../services/factory-arabic-translation-workbook/factoryArabicTranslationWorkbook";
import {
  TranslationRouteError,
  previewSummary,
  previewForResponse,
  auditSafeIdList,
  buildPreview,
} from "./factoryArabicTranslationRoutesHelpers";

type TranslationPreviewRow = TranslationPreviewEnvelope["rows"][number];

/** Everything the apply transaction needs from the request. */
export type ArabicTranslationApplyInput = {
  companyId: number;
  buffer: Buffer;
  fileName: string;
  mode: TranslationImportMode;
  suppliedPreviewToken: string;
  session: Request["session"];
};

async function lockTranslationCatalog(tx: DbTransaction, companyId: number) {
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
}

/** Refuses a preview that no longer matches the supplied token or that is blocked. */
function assertPreviewApplicable(preview: TranslationPreviewEnvelope, suppliedPreviewToken: string) {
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
}

/** Writes one row's product name/description translation; returns the updated id, or null when it has none. */
async function applyProductTranslation(
  tx: DbTransaction,
  companyId: number,
  row: TranslationPreviewRow,
  productId: number
) {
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

  if (!(row.changes.productNameAr || row.changes.descriptionAr)) return null;
  const [updatedProduct] = await tx
    .update(factoryBaleProducts)
    .set(productChanges)
    .where(
      and(
        eq(factoryBaleProducts.id, productId),
        eq(factoryBaleProducts.companyId, companyId),
        isNull(factoryBaleProducts.deletedAt)
      )
    )
    .returning({ id: factoryBaleProducts.id });
  if (!updatedProduct) {
    throw new TranslationRouteError(409, `Product ${row.productId} changed during import. Preview again.`);
  }
  return updatedProduct.id;
}

async function applyCategoryTranslations(tx: DbTransaction, companyId: number, categoryTargets: Map<number, string>) {
  const changedCategoryIds: number[] = [];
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
  return changedCategoryIds;
}

/**
 * Updates the product rows in preview order, collecting each row's category
 * translation, then updates the categories. Returns the changed ids.
 */
async function applyPreviewRows(tx: DbTransaction, companyId: number, preview: TranslationPreviewEnvelope) {
  const changedProductIds: number[] = [];
  const categoryTargets = new Map<number, string>();

  for (const row of preview.rows) {
    if (row.status !== "update" || !row.productId) continue;

    const updatedProductId = await applyProductTranslation(tx, companyId, row, row.productId);
    if (updatedProductId !== null) changedProductIds.push(updatedProductId);

    if (row.categoryId && row.changes.categoryNameAr && row.targetCategoryNameAr) {
      categoryTargets.set(row.categoryId, row.targetCategoryNameAr);
    }
  }

  const changedCategoryIds = await applyCategoryTranslations(tx, companyId, categoryTargets);
  return { changedProductIds, changedCategoryIds };
}

/**
 * Re-previews the workbook under catalog row locks, applies it when the
 * preview still matches, and records the import audit event.
 */
export async function applyArabicTranslationImport(tx: DbTransaction, input: ArabicTranslationApplyInput) {
  const { companyId, buffer, fileName, mode, suppliedPreviewToken, session } = input;
  await lockTranslationCatalog(tx, companyId);

  const preview = await buildPreview({
    companyId,
    buffer,
    mode,
    executor: tx as unknown as Pick<typeof db, "select">,
  });

  assertPreviewApplicable(preview, suppliedPreviewToken);

  const { changedProductIds, changedCategoryIds } = await applyPreviewRows(tx, companyId, preview);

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
    appliedByUserId: String(session.userId),
    companyId,
  };
  const auditSummary = {
    ...summary,
    changedProductIds: auditSafeIdList(uniqueProductIds),
    changedCategoryIds: auditSafeIdList(uniqueCategoryIds),
  };

  await writeAuditEvent(
    {
      userId: String(session.userId ?? ""),
      username: String(session.username ?? session.userId ?? "unknown"),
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
}
