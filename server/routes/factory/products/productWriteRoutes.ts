/**
 * factoryProductsRoutes: FactoryProductWrite endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { logger } from "../../../lib/logger";
import { db, type DatabaseOrTransaction } from "../../../db";
import {
  editableProductBalesScope,
  syncLinkedBaleProductName,
} from "../../../services/factory/products/syncLinkedBaleProductName";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { pickEditableProductFields, productWriteFailure } from "../../../services/factory/products/productWriteHelpers";
import { resolveNewProductCodes } from "../../../services/factory/products/productArticleCodes";
import {
  insertProductWithCodeRetry,
  productCreationAuthorizationError,
  productNameTaken,
} from "../../../services/factory/products/productCreation";
import { validateRequest } from "../../../lib/validateRequest";
import {
  createFactoryProductInput,
  updateFactoryProductInput,
} from "../../../services/factory/products/factoryProductSchemas";

export function registerFactoryProductWriteRoutes(app: Express) {
  app.post(
    "/api/factory/bale-products",
    requireAuth,
    validateRequest(createFactoryProductInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const callerRole = req.user?.role || "";
        const authorizationError = await productCreationAuthorizationError(callerRole, req.body.adminAuth, companyId);
        if (authorizationError) {
          return res.status(403).json({ message: authorizationError });
        }

        const codes = await resolveNewProductCodes(companyId, req.body);
        if ("error" in codes) return res.status(400).json(codes.error);
        const { articleCode, code } = codes;

        // Reject duplicate names (case-insensitive) within same company
        const nameToCheck = (req.body.name || "").trim();
        if (nameToCheck && (await productNameTaken(companyId, nameToCheck))) {
          return res.status(400).json({ message: `A product named "${nameToCheck}" already exists` });
        }

        const product = await insertProductWithCodeRetry(companyId, req.body, articleCode, code);
        res.json(product);
      } catch (error: unknown) {
        logger.error("Error creating factory bale product:", { error });
        const failure = productWriteFailure(error);
        res.status(failure.status).json(failure.body);
      }
    }
  );

  app.patch(
    "/api/factory/bale-products/:id",
    requireAuth,
    validateRequest(updateFactoryProductInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const { fields, rejected } = pickEditableProductFields(req.body);
        if (rejected.length > 0) {
          return res.status(400).json({
            message: `These product fields cannot be edited: ${rejected.join(", ")}`,
            code: "PRODUCT_FIELD_NOT_EDITABLE",
          });
        }
        const scope = and(eq(factoryBaleProducts.id, id), eq(factoryBaleProducts.companyId, companyId));
        const apply = async (writer: DatabaseOrTransaction) => {
          const [updated] = await writer
            .update(factoryBaleProducts)
            .set({ ...fields, updatedAt: new Date() })
            .where(scope)
            .returning();
          return updated;
        };
        const updated =
          typeof fields.name === "string"
            ? await db.transaction(async (tx) => {
                const [existing] = await tx.select().from(factoryBaleProducts).where(scope).for("update");
                if (!existing) return undefined;
                const updated = await apply(tx);
                if (updated && updated.name !== existing.name) {
                  await tx
                    .update(factoryBales)
                    .set({ productName: updated.name, updatedAt: new Date() })
                    .where(editableProductBalesScope(id, companyId));
                  await syncLinkedBaleProductName(tx, existing, updated.name);
                }
                return updated;
              })
            : await apply(db);

        if (!updated) return res.status(404).json({ message: "Product not found" });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error updating factory bale product:", { error: error });
        const failure = productWriteFailure(error);
        res.status(failure.status).json(failure.body);
      }
    }
  );
}
