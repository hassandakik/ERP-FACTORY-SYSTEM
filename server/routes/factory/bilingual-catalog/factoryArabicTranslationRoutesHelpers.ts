// Extracted from ./factoryArabicTranslationRoutes.ts
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { sizeLimitLabel, spreadsheetImportLimitBytes } from "@shared/fileSizePolicy";
import { getErrorMessage } from "../../../lib/httpHandlers";
import {
  XLSX_MIME,
  TranslationRouteError,
} from "../../../services/factory/bilingual-catalog/factoryArabicTranslationHelpers";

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

export function sendRouteError(res: Response, error: unknown): Response {
  if (error instanceof TranslationRouteError) {
    return res.status(error.status).json({ message: error.message, ...error.details });
  }
  return res.status(400).json({ message: getErrorMessage(error) });
}
