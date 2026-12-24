// Extracted from ./productImportRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { errorStatus, getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { readUploadedWorkbook, sheetRowsAsObjects } from "../../../lib/uploadedWorkbook";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { toMoney } from "../../../lib/money";
import { factoryBaleProducts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { emptyBody, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { factoryProductSpreadsheetUpload } from "./factoryProductSpreadsheetUpload";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const validateBaleImportInput = { body: emptyBody } satisfies RequestSchemas;

export function registerBaleImportValidationRoute(app: Express) {
  app.post(
    "/api/factory/bales/validate-import",
    requireAuth,
    factoryProductSpreadsheetUpload,
    validateRequest(validateBaleImportInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const workbook = await readUploadedWorkbook(req.file.buffer, { cellDates: true, file: req.file });
        const sheetName = workbook.SheetNames[0];
        const rows = sheetRowsAsObjects(workbook.sheets.get(sheetName));

        const getVal = (row: Record<string, unknown>, ...keys: string[]) => {
          const rowKeys = Object.keys(row);
          for (const k of keys) {
            const found = rowKeys.find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
            if (found && row[found] !== undefined && row[found] !== null && String(row[found]).trim() !== "")
              return row[found];
          }
          return undefined;
        };

        const allProducts = await db
          .select()
          .from(factoryBaleProducts)
          .where(eq(factoryBaleProducts.companyId, companyId));
        const indexProducts = () => {
          const productByArticle = new Map();
          for (const p of allProducts) {
            if (p.articleCode) productByArticle.set(p.articleCode.trim().toUpperCase(), p);
          }
          return productByArticle;
        };
        const productByArticle = indexProducts();

        const validRows: {
          rowIndex: number;
          articleCode: string;
          productName: string;
          productId: number;
          quantity: number;
          weight: number;
          productionDate: string;
        }[] = [];
        const skippedRows: { rowIndex: number; articleCode: string; reason: string }[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const rawCode = getVal(
            row,
            "ITEM BARCODE",
            "Item Barcode",
            "itemBarcode",
            "articleCode",
            "article_code",
            "ArticleCode",
            "Article Code",
            "barcode",
            "Barcode",
            "ITEM NAME",
            "Item Name"
          );
          const readArticleCode = () => (rawCode ? String(rawCode).trim().toUpperCase() : "");
          const articleCode = readArticleCode();
          if (!articleCode) {
            skippedRows.push({ rowIndex: i + 2, articleCode: "", reason: "Empty article code" });
            continue;
          }

          const product = productByArticle.get(articleCode);
          if (!product) {
            skippedRows.push({ rowIndex: i + 2, articleCode, reason: "Article code not found in products" });
            continue;
          }

          const readQuantity = () =>
            parseInt(String(getVal(row, "QUANTITY", "Quantity", "quantity", "qty", "Qty") ?? "1"));
          const rawQty = readQuantity();
          if (isNaN(rawQty) || rawQty <= 0) {
            skippedRows.push({ rowIndex: i + 2, articleCode, reason: "Invalid quantity (must be > 0)" });
            continue;
          }
          const weight = toMoney(product.weightPerBaleKg || "25").toNumber();

          const rawDate = getVal(
            row,
            "PRODUCTION DATE",
            "Production Date",
            "productionDate",
            "production_date",
            "date",
            "Date"
          );
          const parseImportDate = () => {
            if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
              return rawDate;
            } else if (rawDate) {
              const dateStr = String(rawDate).trim();
              const parsed = new Date(dateStr);
              if (!isNaN(parsed.getTime())) {
                return parsed;
              }
            }
            return null;
          };

          const prodDate = parseImportDate();
          if (!prodDate) {
            skippedRows.push({ rowIndex: i + 2, articleCode, reason: "No valid production date" });
            continue;
          }

          validRows.push({
            rowIndex: i + 2,
            articleCode,
            productName: product.name,
            productId: product.id,
            quantity: rawQty,
            weight,
            productionDate: prodDate.toISOString().split("T")[0],
          });
        }

        const totalBales = validRows.reduce((sum, r) => sum + r.quantity, 0);
        const totalWeight = validRows.reduce((sum, r) => sum + r.quantity * r.weight, 0);

        return res.json({
          totalRows: rows.length,
          validRows,
          skippedRows,
          totalBales,
          totalWeight,
          totalProducts: allProducts.length,
        });
      } catch (innerErr: unknown) {
        logger.error("Validate import error:", { error: innerErr });
        return res.status(errorStatus(innerErr)).json({ message: getErrorMessage(innerErr) });
      }
    }
  );
}
