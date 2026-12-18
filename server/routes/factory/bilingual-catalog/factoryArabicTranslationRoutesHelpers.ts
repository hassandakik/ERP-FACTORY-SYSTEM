// Extracted from ./factoryArabicTranslationRoutes.ts
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { sizeLimitLabel, spreadsheetImportLimitBytes } from "@shared/fileSizePolicy";
import { and, eq, isNull } from "drizzle-orm";
import { factoryBaleProducts, factoryCategories } from "@shared/schema";
import { parseFactoryArabicImportMode } from "@shared/factoryBilingualContract";
import { db, type DatabaseOrTransaction } from "../../../db";
import { contentDisposition } from "../../../lib/contentDisposition";
import { getErrorMessage } from "../../../lib/httpHandlers";
import {
  createArabicTranslationPreviewEnvelope,
  createWorkbookSha256,
  parseArabicTranslationWorkbook,
  previewArabicTranslationImport,
  type TranslationCatalogProduct,
  type TranslationImportMode,
  type TranslationPreview,
  type TranslationPreviewEnvelope,
} from "../../../services/factory-arabic-translation-workbook/factoryArabicTranslationWorkbook";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const MAX_PREVIEW_RESPONSE_ROWS = 200;

const AUDIT_BRANCH_SIZE = 100;

function receiveArabicWorkbook(req: Request, res: Response, next: NextFunction): void {
  const maxBytes = spreadsheetImportLimitBytes(req.session?.currentRole);
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, callback) => {
      const validExtension = file.originalname.toLowerCase().endsWith(".xlsx");
      const validMime = !file.mimetype || file.mimetype === XLSX_MIME || file.mimetype === "application/octet-stream";
      if (!validExtension || !validMime) {
        callback(new Error("Only .xlsx files are supported"));
        return;
      }
      callback(null, true);
    },
  }).single("file")(req, res, next);
}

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

export function uploadArabicWorkbook(req: Request, res: Response, next: NextFunction): void {
  receiveArabicWorkbook(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    const tooLarge = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
    const message = tooLarge
      ? `Workbook exceeds the ${sizeLimitLabel(spreadsheetImportLimitBytes(req.session?.currentRole))} upload limit`
      : getErrorMessage(error);
    res.status(tooLarge ? 413 : 400).json({ code: tooLarge ? "UPLOAD_FILE_TOO_LARGE" : "INVALID_UPLOAD", message });
  });
}

export function getFactoryCompanyId(req: Request): number | null {
  const value = Number(req.session?.factoryCompanyId);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function getImportMode(value: unknown): TranslationImportMode {
  return parseFactoryArabicImportMode(value);
}

export function getUpload(req: Request): { buffer: Buffer; fileName: string } {
  const file = (
    req as Request & {
      file?: { buffer: Buffer; originalname: string };
    }
  ).file;
  if (!file?.buffer) {
    throw new TranslationRouteError(400, "An .xlsx workbook is required");
  }
  return {
    buffer: file.buffer,
    fileName: file.originalname.trim().slice(0, 255) || "factory-arabic-names.xlsx",
  };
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

export function sendWorkbook(res: Response, workbook: Buffer, fileName: string): Response {
  res.setHeader("Content-Type", XLSX_MIME);
  res.setHeader("Content-Disposition", contentDisposition(fileName, "attachment"));
  res.setHeader("Cache-Control", "private, no-store");
  return res.send(workbook);
}

export function sendRouteError(res: Response, error: unknown): Response {
  if (error instanceof TranslationRouteError) {
    return res.status(error.status).json({ message: error.message, ...error.details });
  }
  return res.status(400).json({ message: getErrorMessage(error) });
}
