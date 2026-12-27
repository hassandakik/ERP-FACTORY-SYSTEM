// Extracted from ./registerSupplierProformaEditRoutes.ts
import { parseId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";
import { logAudit } from "../helpers/_helpers";
import { Express, type Request, type RequestHandler, type Response } from "express";
import { db } from "../../db";
import { and, eq, sql } from "drizzle-orm";
import { buildAliasMap, resolveBarcode } from "../../services/helpers/proformaBarcodeHelpers";
import { supplierProformaLines, supplierProformas } from "@shared/schema";
import { validateRequest } from "../../lib/validateRequest";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  createProformaInput,
  sanitizeDecimal,
  batchInsertProformaLines,
} from "../../services/supplier-proforma/supplierProformaLines";

export function registerSupplierProformaListCreateRoutes(app: Express, requireAuth: RequestHandler) {
  app.get("/api/suppliers/:supplierId/proformas", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const supplierId = parseId(req.params.supplierId);
      if (supplierId === null) return res.status(400).json({ message: "Invalid id" });
      const proformas = await db
        .select()
        .from(supplierProformas)
        .where(
          and(
            eq(supplierProformas.supplierId, supplierId),
            sql`(${supplierProformas.companyId} = ${companyId} OR (${supplierProformas.destinationCompanyId} = ${companyId} AND EXISTS (SELECT 1 FROM companies child WHERE child.id = ${companyId} AND child.parent_company_id = ${supplierProformas.companyId})))`
          )
        );
      res.json(proformas);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.get("/api/suppliers/:supplierId/proformas/:proformaId", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const proformaId = parseId(req.params.proformaId);
      if (proformaId === null) return res.status(400).json({ message: "Invalid id" });
      const [proforma] = await db
        .select()
        .from(supplierProformas)
        .where(
          and(
            eq(supplierProformas.id, proformaId),
            sql`(${supplierProformas.companyId} = ${companyId} OR (${supplierProformas.destinationCompanyId} = ${companyId} AND EXISTS (SELECT 1 FROM companies child WHERE child.id = ${companyId} AND child.parent_company_id = ${supplierProformas.companyId})))`
          )
        );
      if (!proforma) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));
      const lines = await db
        .select()
        .from(supplierProformaLines)
        .where(eq(supplierProformaLines.proformaId, proformaId));
      res.json({ ...proforma, lines });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.post(
    "/api/suppliers/:supplierId/proformas",
    requireAuth,
    validateRequest(createProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const supplierId = parseId(req.params.supplierId);
        if (supplierId === null) return res.status(400).json({ message: "Invalid id" });
        const { reference, notes, lines, destinationCompanyId } = req.body;
        const destinationId = destinationCompanyId == null ? companyId : parseId(String(destinationCompanyId));
        if (destinationId === null) return res.status(400).json({ message: "Invalid destination company" });
        const destinationAllowed = await db.execute(sql`
        SELECT 1 FROM companies destination JOIN companies owner ON owner.id = ${companyId}
        WHERE destination.id = ${destinationId}
          AND (destination.id = owner.id OR destination.parent_company_id = owner.id)
        LIMIT 1
      `);
        if (!destinationAllowed.rows.length)
          return res.status(403).json({ message: "Destination must be this company or its linked child company" });
        // The proforma record belongs to the active company, but a child company
        // may create one for a supplier master owned by its explicitly linked
        // parent. Keep the boundary strict: active company + parent_company_id
        // only, never the legacy/global parent setting or an unrelated company.
        const supplierCheck = await db.execute(sql`
        SELECT s.id
        FROM suppliers s
        JOIN companies active_company ON active_company.id = ${companyId}
        WHERE s.id = ${supplierId}
          AND s.deleted_at IS NULL
          AND (
            s.company_id = ${companyId}
            OR s.company_id = active_company.parent_company_id
          )
        LIMIT 1
      `);
        if (supplierCheck.rows.length === 0) return res.status(404).json({ message: "Supplier not found" });

        // Resolve alias codes to primary stock-item codes so that proforma lines
        // are always stored with the canonical code regardless of what code the
        // supplier's packing-list used.
        const aliasMap =
          lines && Array.isArray(lines) && lines.length > 0 ? (await buildAliasMap(companyId)).map : null;
        // Phase 21 (B): the proforma, its lines and the create audit commit together.
        const proforma = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(supplierProformas)
            .values({
              companyId,
              supplierId,
              destinationCompanyId: destinationId,
              reference: reference || "Untitled",
              notes: notes || null,
            })
            .returning();
          if (aliasMap && Array.isArray(lines)) {
            const lineValues = lines.map((l) => ({
              proformaId: created.id,
              barcode: resolveBarcode(String(l.barcode || "").trim(), aliasMap),
              itemName: String(l.itemName || "").trim(),
              qty: parseInt(l.qty) || 0,
              weightPerBale: sanitizeDecimal(l.weightPerBale),
              pricePerBale: sanitizeDecimal(l.pricePerBale),
            }));
            await batchInsertProformaLines(lineValues, tx);
          }
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "create",
              tableName: "supplier_proformas",
              recordId: created.id,
              recordIdentifier: created.reference || `Proforma#${created.id}`,
              changes: { supplierId: { old: null, new: supplierId }, reference: { old: null, new: created.reference } },
            },
            tx
          );
          return created;
        });
        const allLines = await db
          .select()
          .from(supplierProformaLines)
          .where(eq(supplierProformaLines.proformaId, proforma.id));
        res.json({ ...proforma, lines: allLines });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );
}
