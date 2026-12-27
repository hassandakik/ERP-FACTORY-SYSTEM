// Extracted from ./_helpers.ts to keep that module under the source-size cap.
import multer from "multer";
import { sizeLimitLabel, spreadsheetImportLimitBytes } from "@shared/fileSizePolicy";
import { checkImportSpreadsheetFile } from "../../services/git/fifoAllocate";

export const gitUpload = {
  single(fieldName: string) {
    return (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
      const maxBytes = spreadsheetImportLimitBytes(req.session?.currentRole);
      multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: maxBytes, files: 1 },
        fileFilter: (_req, file, cb) => {
          const refused = checkImportSpreadsheetFile(file);
          if (refused) cb(refused);
          else cb(null, true);
        },
      }).single(fieldName)(req, res, (err) => {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            code: "UPLOAD_FILE_TOO_LARGE",
            message: `File exceeds the ${sizeLimitLabel(maxBytes)} Excel import limit.`,
          });
          return;
        }
        next(err);
      });
    };
  },
};
