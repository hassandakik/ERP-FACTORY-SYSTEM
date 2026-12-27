// Extracted from ./retailFashionRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  RETAIL_NO_BRAND_NAME,
  retailLabelPrintEvents,
  retailProducts,
  retailProductVariants,
  users,
} from "@shared/schema";
import { requireAuth, requireNonPOS, requireRole } from "../auth";
import { z } from "zod";
import { emptyQuery, idParams, type RequestSchemas } from "../lib/validateRequest";
import {
  previewRetailSupplierItemDeletion,
  deleteRetailSupplierItem,
} from "../services/retail/retailSupplierItemDeletion";
import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { validateRequest, validatedInput } from "../lib/validateRequest";
import { retailActiveInput, retailLabelsInput } from "./retailFashionRouteSchemas";
import { currentUserId, requireRetailCompany } from "./pos/retailPosContext";
import { labelRequestSchema, loadLabelRows, toNumber } from "../services/retail/validateQuickAddVariants";
import { registerRetailQuickAddRoutes } from "./registerRetailQuickAddRoutes";
import { renderBarcodeSvg } from "./barcodeImageBandwidthMiddleware";

const supplierItemDeletionInput = {
  params: idParams,
  query: emptyQuery,
  body: z.discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("preview") }),
    z.strictObject({ mode: z.literal("delete"), confirmationHash: z.string().regex(/^[a-f0-9]{64}$/) }),
  ]),
} satisfies RequestSchemas;

async function handleSupplierItemDeletion(req: Request, res: Response) {
  try {
    const companyId = await requireRetailCompany(req, res);
    if (!companyId) return;
    const {
      params: { id: variantId },
      body,
    } = validatedInput(req, supplierItemDeletionInput);
    res.set("Cache-Control", "no-store");
    if (body.mode === "preview") {
      return res.json(await previewRetailSupplierItemDeletion(companyId, variantId));
    }
    return res.json(
      await deleteRetailSupplierItem(companyId, variantId, body.confirmationHash, {
        userId: currentUserId(req),
        username: req.user?.username ?? null,
      })
    );
  } catch (error) {
    return res.status(409).json({ message: getErrorMessage(error) });
  }
}

export function registerRetailFashionRoutes(app: Express): void {
  registerRetailQuickAddRoutes(app);

  /** Existing styles for a brand, so quick add can extend a style instead of re-creating it. */
  app.get("/api/retail/styles", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const brandId = Number(req.query.brandId);
      const rows = await db
        .select({ id: retailProducts.id, name: retailProducts.name, category: retailProducts.category })
        .from(retailProducts)
        .where(
          and(
            eq(retailProducts.companyId, companyId),
            Number.isInteger(brandId) && brandId > 0 ? eq(retailProducts.brandId, brandId) : undefined
          )
        )
        .orderBy(retailProducts.name)
        .limit(500);
      res.json(rows);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /**
   * Returns printable label data and records an audit row per variant. The
   * barcode printed is always the variant's stored barcode; printing never
   * issues or changes a barcode, so reprints keep the same identity.
   */
  app.post("/api/retail/labels", requireAuth, requireNonPOS, validateRequest(retailLabelsInput), async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const userId = currentUserId(req);
      const body = labelRequestSchema.parse(req.body);
      const copiesByVariant = new Map<number, number>();
      for (const item of body.items) {
        copiesByVariant.set(item.variantId, (copiesByVariant.get(item.variantId) ?? 0) + item.copies);
      }
      const variantIds = [...copiesByVariant.keys()];
      const rows = await loadLabelRows(companyId, variantIds);
      if (rows.length !== variantIds.length) return res.status(404).json({ message: "Retail variant not found" });

      // Render requested barcode artwork in the single authenticated label response,
      // instead of making hundreds of independent rate-limited image requests.
      // Validate rendering before recording the prepared print job.
      const barcodeSvgs = new Map<number, string>();
      if (body.includeBarcodeSvg) {
        for (const row of rows) {
          barcodeSvgs.set(row.variantId, await renderBarcodeSvg(row.barcode));
        }
      }

      const printed = await db
        .select({ variantId: retailLabelPrintEvents.variantId })
        .from(retailLabelPrintEvents)
        .where(
          and(eq(retailLabelPrintEvents.companyId, companyId), inArray(retailLabelPrintEvents.variantId, variantIds))
        )
        .groupBy(retailLabelPrintEvents.variantId);
      const printedBefore = new Set(printed.map((row) => row.variantId));

      await db.insert(retailLabelPrintEvents).values(
        rows.map((row) => ({
          companyId,
          variantId: row.variantId,
          barcode: row.barcode,
          copies: copiesByVariant.get(row.variantId) ?? 1,
          layout: body.layout,
          isReprint: printedBefore.has(row.variantId),
          createdBy: userId,
        }))
      );

      const order = new Map(variantIds.map((id, index) => [id, index]));
      res.status(201).json({
        layout: body.layout,
        labels: rows
          .sort((a, b) => (order.get(a.variantId) ?? 0) - (order.get(b.variantId) ?? 0))
          .map((row) => ({
            ...row,
            brand: row.brand ?? RETAIL_NO_BRAND_NAME,
            sellingPrice: toNumber(row.sellingPrice),
            copies: copiesByVariant.get(row.variantId) ?? 1,
            isReprint: printedBefore.has(row.variantId),
            ...(body.includeBarcodeSvg ? { barcodeSvg: barcodeSvgs.get(row.variantId) } : {}),
          })),
      });
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/variants/:id/labels", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const variantId = Number(req.params.id);
      if (!Number.isInteger(variantId) || variantId <= 0) return res.status(400).json({ message: "Invalid variant" });
      const rows = await db
        .select({
          id: retailLabelPrintEvents.id,
          barcode: retailLabelPrintEvents.barcode,
          copies: retailLabelPrintEvents.copies,
          layout: retailLabelPrintEvents.layout,
          isReprint: retailLabelPrintEvents.isReprint,
          createdAt: retailLabelPrintEvents.createdAt,
          createdBy: users.username,
        })
        .from(retailLabelPrintEvents)
        .leftJoin(users, eq(users.id, retailLabelPrintEvents.createdBy))
        .where(and(eq(retailLabelPrintEvents.companyId, companyId), eq(retailLabelPrintEvents.variantId, variantId)))
        .orderBy(desc(retailLabelPrintEvents.createdAt))
        .limit(200);
      res.json(rows);
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  /**
   * Archive / restore. Archiving only hides an item from selling and browsing; it never
   * deletes the variant, its barcode, sales lines, returns or stock movements.
   */
  app.patch(
    "/api/retail/variants/:id/active",
    requireAuth,
    requireNonPOS,
    validateRequest(retailActiveInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const {
          params: { id: variantId },
          body: { active },
        } = validatedInput(req, retailActiveInput);
        const [updated] = await db
          .update(retailProductVariants)
          .set({ active, updatedAt: new Date() })
          .where(and(eq(retailProductVariants.id, variantId), eq(retailProductVariants.companyId, companyId)))
          .returning({ id: retailProductVariants.id, productId: retailProductVariants.productId });
        if (!updated) return res.status(404).json({ message: "Retail variant not found" });
        if (active) {
          // Restoring a variant makes its style sellable again.
          await db
            .update(retailProducts)
            .set({ active: true, updatedAt: new Date() })
            .where(and(eq(retailProducts.id, updated.productId), eq(retailProducts.companyId, companyId)));
        }
        res.json({ id: updated.id, active });
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // A financial deletion is separate from ordinary archive/restore and requires elevated access.
  app.post(
    "/api/retail/variants/:id/supplier-credit-delete",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(supplierItemDeletionInput),
    (req, res) => handleSupplierItemDeletion(req, res)
  );

  app.patch(
    "/api/retail/products/:id/active",
    requireAuth,
    requireNonPOS,
    validateRequest(retailActiveInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const {
          params: { id: productId },
          body: { active },
        } = validatedInput(req, retailActiveInput);
        const [updated] = await db
          .update(retailProducts)
          .set({ active, updatedAt: new Date() })
          .where(and(eq(retailProducts.id, productId), eq(retailProducts.companyId, companyId)))
          .returning({ id: retailProducts.id });
        if (!updated) return res.status(404).json({ message: "Retail product not found" });
        res.json({ id: updated.id, active });
      } catch (error) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
