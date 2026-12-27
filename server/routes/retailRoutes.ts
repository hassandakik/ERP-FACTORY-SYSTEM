import type { Express } from "express";
import { retailImportRowSchema } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { requireRetailCompany } from "./retailCompanyGuard";
import { registerRetailOnlineOrderStaffRoutes } from "./retailOnlineOrderStaffRoutes";
import { registerRetailProductEditRoutes } from "./registerRetailProductEditRoutes";
import { runRetailImport, type RetailImportContext } from "./retailImportBatch";
import { normalize } from "../services/retailLoadProducts";
import { z } from "zod";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../lib/validateRequest";

// No client posts here today; the handler reads rows (each a retailImportRowSchema
// row) and an optional batch idempotency key, and keeps its own row-count checks.
const retailImportInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z.array(retailImportRowSchema.strict()).optional(),
    idempotencyKey: z.union([z.string(), z.number()]).nullable().optional(),
  }),
} satisfies RequestSchemas;

/** Refuses a file that gives one barcode to two variants or repeats a variant/location row. */
function assertUniqueImportRows(rows: z.infer<typeof retailImportRowSchema>[]) {
  const uploadBarcodes = new Map<string, string>();
  const uploadVariantLocations = new Set<string>();

  for (const row of rows) {
    const barcodeKey = normalize(row.barcode);
    const variantKey = `${normalize(row.code)}|${normalize(row.color)}|${normalize(row.size)}`;
    const previousVariant = uploadBarcodes.get(barcodeKey);
    if (previousVariant && previousVariant !== variantKey) {
      throw new Error(`Barcode ${row.barcode} is assigned to more than one product/color/size in the file`);
    }
    uploadBarcodes.set(barcodeKey, variantKey);

    const stockKey = `${variantKey}|${normalize(row.location)}`;
    if (uploadVariantLocations.has(stockKey)) {
      throw new Error(
        `Duplicate product/color/size/location row: ${row.code} / ${row.color} / ${row.size} / ${row.location}`
      );
    }
    uploadVariantLocations.add(stockKey);
  }
}

export function registerRetailRoutes(app: Express) {
  registerRetailProductEditRoutes(app);
  registerRetailProductCatalogRoutes(app);
  registerRetailOnlineOrderStaffRoutes(app);
}

function registerRetailProductCatalogRoutes(app: Express) {
  app.post("/api/retail/import", requireAuth, requireNonPOS, validateRequest(retailImportInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;

      const body = validatedInput(req, retailImportInput).body;
      const rows = body.rows ?? [];
      const importBatchKey = String(
        body.idempotencyKey || `retail-import-${Date.now()}-${req.user?.id ?? req.session.userId ?? "unknown"}`
      ).slice(0, 191);
      if (!rows.length) return res.status(400).json({ message: "No import rows supplied" });
      if (rows.length > 5000) {
        return res.status(400).json({ message: "Import is limited to 5,000 rows per file" });
      }

      assertUniqueImportRows(rows);

      const context: RetailImportContext = { companyId, rows, importBatchKey, user: req.user };
      const result = await db.transaction(async (tx) => runRetailImport(tx, context));

      res.json(result);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });
}
