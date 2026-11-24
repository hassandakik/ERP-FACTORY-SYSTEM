// Extracted from ./chatbotPoImportRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "../lib/logger";
import { storage } from "../storage";
import { requireAuth } from "../auth";
import { spreadsheetUpload } from "./_helpers";
import { generalUploadLimitBytes, sizeLimitLabel } from "@shared/fileSizePolicy";
import { extractPOFromText } from "../chatService";
import { readExcel, sheetToJson } from "../excelHelper";
import { requireAIActionPermission } from "../lib/aiActionPermission";
import { supplierService } from "./suppliers/supplierService";
import { moneyString } from "../lib/money";
import { validateRequest } from "../lib/validateRequest";
import {
  amountOrZero,
  col,
  createPoImportMatchers,
  parsePoFileInput,
  readPoHeaderFields,
  sumLineTotals,
} from "./registerChatbotPoImportRoutesPart1Helpers";

export { amountOrZero } from "./registerChatbotPoImportRoutesPart1Helpers";

export function registerChatbotPoImportRoutesPart1(app: Express) {
  // ── PO File Parse (AI-powered) ────────────────────────────────────
  app.post(
    "/api/chatbot/parse-po-file",
    requireAuth,
    spreadsheetUpload.single("file"),
    validateRequest(parsePoFileInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const denied = await requireAIActionPermission(req, "draft");
        if (denied) return res.status(denied.code).json({ message: denied.message });

        const fileExt = (req.file.originalname || "").toLowerCase().split(".").pop();
        // This mixed AI endpoint accepts PDFs as well as spreadsheets. Keep the
        // stricter document/image policy even though the multipart parser permits
        // the role-aware Excel limit.
        if (!["xlsx", "xls", "csv", "ods"].includes(fileExt ?? "")) {
          const documentLimit = generalUploadLimitBytes(req.file.originalname, req.file.mimetype);
          if (req.file.size > documentLimit) {
            return res.status(413).json({
              code: "UPLOAD_FILE_TOO_LARGE",
              message: `File exceeds the ${sizeLimitLabel(documentLimit)} limit for this file type.`,
            });
          }
        }
        const allSuppliers = await supplierService.list(companyId, "", true);
        const allStockItems = await storage.getAllStockItems(companyId);
        const { tryMatchSupplier, tryMatchItem, buildResponse } = createPoImportMatchers(
          companyId,
          allSuppliers,
          allStockItems
        );

        // ════════════════════════════════════════════════════════════════
        // PDF → always use AI extraction
        // ════════════════════════════════════════════════════════════════
        if (fileExt === "pdf") {
          let pdfText = "";
          try {
            const { PDFParse } = await import("pdf-parse");
            const parser = new PDFParse({ data: new Uint8Array(req.file.buffer) });
            try {
              const parsed = await parser.getText();
              pdfText = parsed.text;
            } finally {
              await parser.destroy();
            }
          } catch (pdfErr: unknown) {
            return res.status(400).json({ message: `Could not read PDF: ${getErrorMessage(pdfErr)}` });
          }
          if (!pdfText.trim())
            return res.status(400).json({ message: "PDF appears to be empty or is image-only (no extractable text)" });

          const extracted = await extractPOFromText(pdfText);
          if (!extracted || !extracted.items.length) {
            return res.status(400).json({
              message:
                "AI could not find any purchase order items in this PDF. Make sure the PDF contains readable text.",
            });
          }
          return res.json(await buildResponse(extracted));
        }

        // ════════════════════════════════════════════════════════════════
        // Excel / CSV → try column mapping first, AI fallback if needed
        // ════════════════════════════════════════════════════════════════
        let rows: Record<string, unknown>[] = [];
        if (fileExt === "csv") {
          const text = req.file.buffer.toString("utf-8");
          const csvLines = text.split(/\r?\n/).filter((l) => l.trim());
          if (csvLines.length < 2) return res.status(400).json({ message: "CSV file has no data rows" });
          const headers = csvLines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
          for (let i = 1; i < csvLines.length; i++) {
            const vals = csvLines[i].split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
            if (vals.every((v) => !v)) continue;
            const row: Record<string, unknown> = {};
            headers.forEach((h, idx) => {
              row[h] = vals[idx] ?? "";
            });
            rows.push(row);
          }
        } else {
          // Excel (.xlsx, .xls, .ods, etc.)
          let wb;
          try {
            wb = await readExcel(req.file.buffer);
          } catch (xlErr: unknown) {
            return res.status(400).json({ message: `Could not read file: ${getErrorMessage(xlErr)}` });
          }
          const sheetName = wb.SheetNames[0];
          if (!sheetName) return res.status(400).json({ message: "Excel file is empty" });
          rows = sheetToJson(wb.Sheets[sheetName]) as Record<string, unknown>[];
        }

        if (!rows.length) return res.status(400).json({ message: "File has no data rows" });

        // Try standard column mapping
        const first = rows[0];
        const {
          poNumber,
          containerNumber,
          supplierCode,
          supplierName,
          currency,
          importDateRaw,
          importDate,
          freight,
          surcharge,
          fumigation,
          documentCharges,
          discount,
          otherCharges,
        } = readPoHeaderFields(first);

        const mappedLines = [];
        for (const row of rows) {
          const itemCode = col(
            row,
            "Item_Barcode",
            "ItemBarcode",
            "Barcode",
            "barcode",
            "Item_Code",
            "ItemCode",
            "Code",
            "SKU",
            "Item Code",
            "Barcode/Code"
          );
          const itemName = col(
            row,
            "Item_Name",
            "ItemName",
            "Name",
            "Description",
            "Item",
            "Product",
            "Item Description"
          );
          // A quantity that does not parse is skipped like a zero one; it used to
          // pass the "<= 0" check as NaN.
          const qty = amountOrZero(col(row, "Quantity", "Qty", "quantity", "qty", "Units", "units"));
          const rate = amountOrZero(
            col(row, "Rate", "Price", "Unit_Price", "UnitPrice", "Unit Price", "rate", "price", "Unit Cost")
          );
          if ((!itemName && !itemCode) || qty.lessThanOrEqualTo(0)) continue;
          const matched = await tryMatchItem(itemCode, itemName);
          mappedLines.push({
            rawName: itemName || itemCode,
            rawCode: itemCode || "",
            stockItemId: matched?.id ?? null,
            stockItemName: matched?.name ?? "",
            qty: qty.toString(),
            rate: moneyString(rate),
            lineTotal: moneyString(qty.times(rate)),
          });
        }

        // If standard mapping found items — use them directly
        if (mappedLines.length > 0) {
          const supplier = tryMatchSupplier(supplierCode) || tryMatchSupplier(supplierName);
          const itemsTotal = sumLineTotals(mappedLines);
          const chargesNet = amountOrZero(freight)
            .plus(amountOrZero(surcharge))
            .plus(amountOrZero(fumigation))
            .plus(amountOrZero(documentCharges))
            .minus(amountOrZero(discount))
            .plus(amountOrZero(otherCharges));
          const unresolvedItems = mappedLines
            .map((l, i) => (l.stockItemId ? null : { index: i, rawName: l.rawName, rawCode: l.rawCode }))
            .filter(Boolean);
          return res.json({
            poNumber,
            containerNumber,
            importDate,
            currency,
            supplierId: supplier?.id ?? null,
            supplierName: supplier?.name ?? (supplierCode || supplierName || ""),
            supplierRaw: supplierCode || supplierName || "",
            lines: mappedLines,
            charges: { freight, surcharge, fumigation, documentCharges, discount, otherCharges },
            itemsTotal: moneyString(itemsTotal),
            grandTotal: moneyString(itemsTotal.plus(chargesNet)),
            unresolvedSupplier: !supplier,
            unresolvedItems,
            allSuppliers: allSuppliers.map((s) => ({ id: s.id, name: s.legalName, code: s.code || "" })),
            allStockItems: allStockItems.map((s) => ({ id: s.id, name: s.name, code: s.code || "" })),
          });
        }

        // AI fallback — flatten rows to plain text and ask AI to parse
        const rawText = rows
          .map((r) =>
            Object.entries(r)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" | ")
          )
          .join("\n");
        const extracted = await extractPOFromText(rawText);
        if (!extracted || !extracted.items.length) {
          return res.status(400).json({
            message:
              "Could not find item rows in the file. Expected columns like Item_Name / Quantity / Rate, or the file may be in an unusual layout.",
            rowCount: rows.length,
            detectedColumns: Object.keys(rows[0] || {}),
          });
        }
        // Merge header-level fields we did find with AI-extracted items
        if (!extracted.poNumber && poNumber) extracted.poNumber = poNumber;
        if (!extracted.containerNumber && containerNumber) extracted.containerNumber = containerNumber;
        if (!extracted.supplierName && supplierName) extracted.supplierName = supplierName;
        if (!extracted.supplierCode && supplierCode) extracted.supplierCode = supplierCode;
        if (!extracted.importDate && importDateRaw) extracted.importDate = importDateRaw;
        return res.json(await buildResponse(extracted));
      } catch (error: unknown) {
        logger.error("PO file parse error:", { error: error });
        res.status(500).json({ message: "Internal server error" });
      }
    }
  );
}
