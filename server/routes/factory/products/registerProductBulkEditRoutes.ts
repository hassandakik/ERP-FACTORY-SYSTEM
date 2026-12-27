// Extracted from ./productBulkRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { checkFactoryAdmin } from "../helpers/_helpers";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import {
  editableProductBalesScope,
  syncLinkedBaleProductName,
} from "../../../services/factory/products/syncLinkedBaleProductName";
import { eq, and, or, inArray, ilike } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import {
  bulkRenameApplyInput,
  bulkRenamePreviewInput,
  bulkToggleActiveInput,
  deleteFactoryByIdInput,
} from "./factoryProductRouteSchemas";

/** Renames one product and carries the new name to its editable bales; undefined when it is not this company's. */
async function renameProductTx(tx: DbTransaction, companyId: number, item: { id: number; newName: string }) {
  const scope = and(eq(factoryBaleProducts.id, item.id), eq(factoryBaleProducts.companyId, companyId));
  const [existing] = await tx.select().from(factoryBaleProducts).where(scope).for("update");
  if (!existing) return undefined;
  const [product] = await tx
    .update(factoryBaleProducts)
    .set({ name: item.newName, updatedAt: new Date() })
    .where(scope)
    .returning();
  if (product && product.name !== existing.name) {
    await tx
      .update(factoryBales)
      .set({ productName: product.name, updatedAt: new Date() })
      .where(editableProductBalesScope(product.id, companyId));
    await syncLinkedBaleProductName(tx, product, product.name);
  }
  return product;
}

export function registerProductBulkEditRoutes(app: Express) {
  app.delete(
    "/api/factory/bale-products/:id",
    requireAuth,
    validateRequest(deleteFactoryByIdInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const [updated] = await db
          .update(factoryBaleProducts)
          .set({ active: false, deletedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(factoryBaleProducts.id, id), eq(factoryBaleProducts.companyId, companyId)))
          .returning();

        if (!updated) return res.status(404).json({ message: "Product not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error deleting factory bale product:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.post(
    "/api/factory/bale-products/bulk-toggle-active",
    requireAuth,
    validateRequest(bulkToggleActiveInput),
    async (req: Request, res: Response) => {
      try {
        // Owners may hide/restore catalogue products without an admin override.
        // Other bulk product mutations remain admin-only.
        if (!hasRolePermission(req.session.currentRole, "company.owner") && !checkFactoryAdmin(req, res)) return;
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { ids, active } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: "ids array required" });
        if (typeof active !== "boolean") return res.status(400).json({ message: "active boolean required" });

        await db
          .update(factoryBaleProducts)
          .set({ active, updatedAt: new Date() })
          .where(and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.id, ids)));

        res.json({ updated: ids.length });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.post(
    "/api/factory/bale-products/bulk-rename-preview",
    requireAuth,
    validateRequest(bulkRenamePreviewInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { codePrefix, find, replace } = req.body;
        if (!codePrefix || find === undefined || find === "" || replace === undefined) {
          return res.status(400).json({ message: "codePrefix, find (non-empty), and replace are required" });
        }

        const products = await db
          .select()
          .from(factoryBaleProducts)
          .where(
            and(
              eq(factoryBaleProducts.companyId, companyId),
              or(
                ilike(factoryBaleProducts.code, `${codePrefix}%`),
                ilike(factoryBaleProducts.articleCode, `${codePrefix}%`)
              )
            )
          )
          .orderBy(factoryBaleProducts.id);

        const matches = products
          .filter((p) => p.name.includes(find))
          .map((p) => ({
            id: p.id,
            code: p.articleCode,
            currentName: p.name,
            newName: p.name.replaceAll(find, replace),
          }));

        res.json({ total: products.length, matches });
      } catch (error: unknown) {
        logger.error("Error previewing bulk rename:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.post(
    "/api/factory/bale-products/bulk-rename-apply",
    requireAuth,
    validateRequest(bulkRenameApplyInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { items } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "No items to rename" });
        }

        let updated = 0;
        for (const item of items) {
          const result = await db.transaction((tx) => renameProductTx(tx, companyId, item));
          if (result) updated++;
        }

        res.json({ updated });
      } catch (error: unknown) {
        logger.error("Error applying bulk rename:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
