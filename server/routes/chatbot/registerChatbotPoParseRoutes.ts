// Extracted from ./chatbotPoImportRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth } from "../../auth";
import { spreadsheetUpload } from "../helpers/_helpers";
import { generalUploadLimitBytes, sizeLimitLabel } from "@shared/fileSizePolicy";
import { extractPOFromText } from "../../chatService";
import { requireAIActionPermission } from "../../lib/aiActionPermission";
import { validateRequest } from "../../lib/validateRequest";
import {
  loadPoCatalogue,
  parsePoFileInput,
  poPreviewPayload,
  previewFromExtraction,
  type PoCatalogue,
} from "./chatbotPoParseHelpers";
import {
  flattenRowsForExtraction,
  mapColumnLines,
  mergeColumnHeader,
  readPdfText,
  readPoColumnCharges,
  readPoColumnHeader,
  readSpreadsheetRows,
} from "./chatbotPoSpreadsheetInput";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export { amountOrZero } from "./chatbotPoParseHelpers";

type UploadedFile = NonNullable<Request["file"]>;

// This mixed AI endpoint accepts PDFs as well as spreadsheets. Keep the
// stricter document/image policy even though the multipart parser permits
// the role-aware Excel limit. Returns the 413 body when the file is too large.
function documentSizeError(file: UploadedFile, fileExt: string | undefined) {
  if (!["xlsx", "xls", "csv", "ods"].includes(fileExt ?? "")) {
    const documentLimit = generalUploadLimitBytes(file.originalname, file.mimetype);
    if (file.size > documentLimit) {
      return {
        code: "UPLOAD_FILE_TOO_LARGE",
        message: `File exceeds the ${sizeLimitLabel(documentLimit)} limit for this file type.`,
      };
    }
  }
  return null;
}

// PDF → always use AI extraction
async function respondFromPdf(file: UploadedFile, res: Response, catalogue: PoCatalogue) {
  let pdfText: string;
  try {
    pdfText = await readPdfText(file.buffer);
  } catch (pdfErr: unknown) {
    return res.status(400).json({ message: `Could not read PDF: ${getErrorMessage(pdfErr)}` });
  }
  if (!pdfText.trim())
    return res.status(400).json({ message: "PDF appears to be empty or is image-only (no extractable text)" });

  const extracted = await extractPOFromText(pdfText);
  if (!extracted || !extracted.items.length) {
    return res.status(400).json({
      message: "AI could not find any purchase order items in this PDF. Make sure the PDF contains readable text.",
    });
  }
  return res.json(await previewFromExtraction(catalogue, extracted));
}

// Excel / CSV → try column mapping first, AI fallback if needed
async function respondFromSpreadsheet(
  file: UploadedFile,
  fileExt: string | undefined,
  res: Response,
  catalogue: PoCatalogue
) {
  const read = await readSpreadsheetRows(file.buffer, fileExt);
  if ("message" in read) return res.status(400).json({ message: read.message });
  const { rows } = read;
  if (!rows.length) return res.status(400).json({ message: "File has no data rows" });

  // Try standard column mapping
  const header = readPoColumnHeader(rows[0]);
  const charges = readPoColumnCharges(rows[0]);
  const mappedLines = await mapColumnLines(catalogue, rows);

  // If standard mapping found items — use them directly
  if (mappedLines.length > 0) {
    return res.json(poPreviewPayload(catalogue, header, mappedLines, charges));
  }

  // AI fallback — flatten rows to plain text and ask AI to parse
  const extracted = await extractPOFromText(flattenRowsForExtraction(rows));
  if (!extracted || !extracted.items.length) {
    return res.status(400).json({
      message:
        "Could not find item rows in the file. Expected columns like Item_Name / Quantity / Rate, or the file may be in an unusual layout.",
      rowCount: rows.length,
      detectedColumns: Object.keys(rows[0] || {}),
    });
  }
  // Merge header-level fields we did find with AI-extracted items
  mergeColumnHeader(extracted, header);
  return res.json(await previewFromExtraction(catalogue, extracted));
}

export function registerChatbotPoParseRoutes(app: Express) {
  // ── PO File Parse (AI-powered) ────────────────────────────────────
  app.post(
    "/api/chatbot/parse-po-file",
    requireAuth,
    spreadsheetUpload.single("file"),
    validateRequest(parsePoFileInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const denied = await requireAIActionPermission(req, "draft");
        if (denied) return res.status(denied.code).json({ message: denied.message });

        const fileExt = (req.file.originalname || "").toLowerCase().split(".").pop();
        const sizeError = documentSizeError(req.file, fileExt);
        if (sizeError) return res.status(413).json(sizeError);
        const catalogue = await loadPoCatalogue(companyId);

        if (fileExt === "pdf") return await respondFromPdf(req.file, res, catalogue);
        return await respondFromSpreadsheet(req.file, fileExt, res, catalogue);
      } catch (error: unknown) {
        logger.error("PO file parse error:", { error: error });
        sendHttpError(res, error, UNEXPECTED_FAILURE);
      }
    }
  );
}
