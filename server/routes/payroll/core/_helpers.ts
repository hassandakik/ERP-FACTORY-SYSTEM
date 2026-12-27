/**
 * Shared state and helpers for the payrollCoreRoutes routes.
 *
 * Extracted verbatim from the former single-file payrollCoreRoutes.ts.
 */
import multer from "multer";
import path from "path";
import fs from "fs";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** Prefer the factory-pinned company ID so cross-tab ERP company switches don't corrupt factory writes. */
export function getFactoryCompanyId(req: import("express").Request): number | null {
  return resolveActiveCompanyId(req);
}

export const workerUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(process.cwd(), "uploads", "workers");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
    },
  }),
});
