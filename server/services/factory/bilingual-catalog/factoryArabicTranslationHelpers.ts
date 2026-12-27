import { and, eq, isNull } from "drizzle-orm";
import { factoryBaleProducts, factoryCategories } from "@shared/schema";
import { parseFactoryArabicImportMode } from "@shared/factoryBilingualContract";
import { db, type DatabaseOrTransaction } from "../../../db";
import {
  createArabicTranslationPreviewEnvelope,
  createWorkbookSha256,
  parseArabicTranslationWorkbook,
  previewArabicTranslationImport,
  type TranslationCatalogProduct,
  type TranslationImportMode,
  type TranslationPreview,
  type TranslationPreviewEnvelope,
} from "../../factory-arabic-translation-workbook/factoryArabicTranslationWorkbook";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const MAX_PREVIEW_RESPONSE_ROWS = 200;

const AUDIT_BRANCH_SIZE = 100;

export class TranslationRouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "TranslationRouteError";
  }
}

export function getImportMode(value: unknown): TranslationImportMode {
  return parseFactoryArabicImportMode(value);
}

export async function loadCatalog(
  companyId: number,
  executor: Pick<DatabaseOrTransaction, "select"> = db
): Promise<TranslationCatalogProduct[]> {
  return executor
    .select({
      id: factoryBaleProducts.id,
      categoryId: factoryBaleProducts.categoryId,
      articleCode: factoryBaleProducts.articleCode,
      name: factoryBaleProducts.name,
      nameAr: factoryBaleProducts.nameAr,
      descriptionAr: factoryBaleProducts.descriptionAr,
      categoryName: factoryCategories.name,
      categoryNameAr: factoryCategories.nameAr,
    })
    .from(factoryBaleProducts)
    .leftJoin(
      factoryCategories,
      and(
        eq(factoryCategories.id, factoryBaleProducts.categoryId),
        eq(factoryCategories.companyId, companyId),
        isNull(factoryCategories.deletedAt)
      )
    )
    .where(and(eq(factoryBaleProducts.companyId, companyId), isNull(factoryBaleProducts.deletedAt)))
    .orderBy(factoryBaleProducts.id);
}

export function previewSummary(preview: TranslationPreview) {
  return {
    totalRows: preview.totalRows,
    matchedProducts: preview.matchedProducts,
    unchangedRows: preview.unchangedRows,
    rowsToApply: preview.rowsToApply,
    productsToUpdate: preview.productsToUpdate,
    categoriesToUpdate: preview.categoriesToUpdate,
    unknownArticleCodes: preview.unknownArticleCodes,
    duplicateArticleCodes: preview.duplicateArticleCodes,
    ambiguousArticleCodes: preview.ambiguousArticleCodes,
    blankOrInvalidArabicNames: preview.blankOrInvalidArabicNames,
    categoryConflicts: preview.categoryConflicts,
    blocked: preview.blocked,
    rejectedRows: preview.rows.filter((row) => !["update", "unchanged"].includes(row.status)).length,
  };
}

export function previewForResponse(preview: TranslationPreviewEnvelope) {
  const rejectedRows = preview.rows.filter((row) => !["update", "unchanged"].includes(row.status));
  return {
    ...preview,
    rows: rejectedRows.slice(0, MAX_PREVIEW_RESPONSE_ROWS),
    returnedRows: Math.min(rejectedRows.length, MAX_PREVIEW_RESPONSE_ROWS),
    totalRejectedRows: rejectedRows.length,
    rowsTruncated: rejectedRows.length > MAX_PREVIEW_RESPONSE_ROWS,
  };
}

function chunkValues<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

export function auditSafeIdList(ids: number[]): unknown {
  const uniqueIds = [...new Set(ids)].sort((left, right) => left - right);
  if (uniqueIds.length <= AUDIT_BRANCH_SIZE) return uniqueIds;

  let level: unknown[] = chunkValues(uniqueIds, AUDIT_BRANCH_SIZE);
  while (level.length > AUDIT_BRANCH_SIZE) {
    level = chunkValues(level, AUDIT_BRANCH_SIZE);
  }
  return level;
}

export async function buildPreview(input: {
  companyId: number;
  buffer: Buffer;
  mode: TranslationImportMode;
  executor?: Pick<DatabaseOrTransaction, "select">;
}): Promise<TranslationPreviewEnvelope> {
  const rows = await parseArabicTranslationWorkbook(input.buffer);
  const preview = previewArabicTranslationImport(
    rows,
    await loadCatalog(input.companyId, input.executor ?? db),
    input.mode
  );
  return createArabicTranslationPreviewEnvelope({
    companyId: input.companyId,
    mode: input.mode,
    workbookSha256: createWorkbookSha256(input.buffer),
    preview,
  });
}
