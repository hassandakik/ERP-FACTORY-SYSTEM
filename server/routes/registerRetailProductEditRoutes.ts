// Extracted from ./retailRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { retailBrands, retailProducts, retailProductVariants, retailProductWriteSchema } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db } from "../db";
import { getErrorMessage, sendHttpError } from "../lib/httpHandlers";
import { validateRequest, validatedInput } from "../lib/validateRequest";
import { updateRetailProductInput } from "./retailProductRouteSchemas";
import { validateRetailVariantPayload } from "../services/retail/retailProductValidation";
import { allocateRetailBarcodes } from "../services/retail/retailBarcodeService";
import {
  RetailStockConflictError,
  writeVariantInventoryWithMovement,
} from "../services/retail/retailProductStockWrites";
import { requireRetailCompany } from "./retailCompanyGuard";
import { registerRetailSupplierImportRoutes } from "./retailSupplierImportRoutes";
import { registerRetailSackIntakeRoutes } from "./retailSackIntakeRoutes";
import { assertUniqueBarcodes, loadProducts, resolveBrand, validateLocations } from "../services/retailLoadProducts";
import { registerRetailProductCatalogRoutes } from "./registerRetailProductCatalogRoutes";
import { appendRetailVariantPhoto } from "../services/retail/appendRetailVariantPhoto";
import { defined } from "@shared/defined";

type InventoryMovementInput = Parameters<typeof writeVariantInventoryWithMovement>[1];

export function registerRetailProductEditRoutes(app: Express) {
  registerRetailSupplierImportRoutes(app);
  registerRetailSackIntakeRoutes(app);

  app.get("/api/retail/brands", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;

      const brands = await db
        .select()
        .from(retailBrands)
        .where(eq(retailBrands.companyId, companyId))
        .orderBy(asc(retailBrands.isNoBrand), asc(retailBrands.name));
      res.json(brands);
    } catch (error) {
      sendHttpError(res, error);
    }
  });

  registerRetailProductCatalogRoutes(app);

  app.patch(
    "/api/retail/products/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateRetailProductInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;

        const {
          params: { id: productId },
          body,
        } = validatedInput(req, updateRetailProductInput);
        // The quick-photo action uses the same existing edit authorization, but
        // intentionally bypasses the full product/stock write workflow.
        if ("appendPhoto" in body) {
          const { variantId, fileId, makeMain } = body.appendPhoto;
          const imageUrls = await appendRetailVariantPhoto(companyId, productId, variantId, fileId, makeMain);
          return res.json({ imageUrls });
        }

        // Price-only updates share existing edit permissions and never write stock.
        if ("updateSellingPrice" in body) {
          return await updateRetailSellingPrice(res, companyId, productId, body.updateSellingPrice);
        }

        const input = retailProductWriteSchema.parse(req.body);
        validateRetailVariantPayload(input);

        const productEditKey = `product-edit:${productId}:${Date.now()}:${defined(req.user, "authenticated user").id}`;

        await db.transaction(async (tx) => {
          const [existingProduct] = await tx
            .select({ id: retailProducts.id })
            .from(retailProducts)
            .where(and(eq(retailProducts.id, productId), eq(retailProducts.companyId, companyId)))
            .limit(1);
          if (!existingProduct) throw new Error("Retail product not found");

          await validateLocations(tx, companyId, input);
          await assertUniqueBarcodes(tx, companyId, input.variants);

          const [duplicateCode] = await tx
            .select({ id: retailProducts.id })
            .from(retailProducts)
            .where(and(eq(retailProducts.companyId, companyId), eq(retailProducts.code, input.code)))
            .limit(1);
          if (duplicateCode && duplicateCode.id !== productId) {
            throw new Error(`Product code already exists: ${input.code}`);
          }
          const brand = await resolveBrand(tx, companyId, input);
          const buildSetInput = () => ({
            code: input.code,
            name: input.name,
            brandId: brand.id,
            category: input.category || null,
            description: input.description || null,
            imageUrls: input.imageUrls,
            active: input.active,
            updatedAt: new Date(),
          });
          await tx
            .update(retailProducts)
            .set(buildSetInput())
            .where(and(eq(retailProducts.id, productId), eq(retailProducts.companyId, companyId)));

          const existingVariants = await tx
            .select({
              id: retailProductVariants.id,
              barcode: retailProductVariants.barcode,
              cost: retailProductVariants.cost,
            })
            .from(retailProductVariants)
            .where(and(eq(retailProductVariants.productId, productId), eq(retailProductVariants.companyId, companyId)));
          const submittedIds = new Set<number>();
          const generatedBarcodes = await allocateRetailBarcodes(
            tx,
            companyId,
            input.variants.filter((variant) => !variant.id && !variant.barcode).length
          );

          for (const variantInput of input.variants) {
            let variantId = variantInput.id;
            let previousCost: number | undefined;

            if (variantId) {
              const existingVariant = existingVariants.find((variant) => variant.id === variantId);
              if (!existingVariant) {
                throw new Error("Variant does not belong to this product");
              }
              submittedIds.add(variantId);
              previousCost = Number(existingVariant.cost);
              // A blank barcode on an existing variant keeps its current identity; it is never regenerated.
              const barcodeChanged = Boolean(variantInput.barcode) && variantInput.barcode !== existingVariant.barcode;
              await tx
                .update(retailProductVariants)
                .set({
                  color: variantInput.color,
                  size: variantInput.size,
                  ...(barcodeChanged ? { barcode: variantInput.barcode, barcodeSource: "manual" } : {}),
                  imageUrls: variantInput.imageUrls,
                  sku: variantInput.sku || null,
                  cost: String(variantInput.cost),
                  sellingPrice: String(variantInput.sellingPrice),
                  lowStockThreshold: String(variantInput.lowStockThreshold),
                  active: variantInput.active,
                  updatedAt: new Date(),
                })
                .where(and(eq(retailProductVariants.id, variantId), eq(retailProductVariants.companyId, companyId)));
            } else {
              const buildValuesInput = () => ({
                companyId,
                productId,
                color: variantInput.color,
                size: variantInput.size,
                barcode: variantInput.barcode || defined(generatedBarcodes.shift(), "allocated retail barcode"),
                barcodeSource: variantInput.barcode ? "manual" : "generated",
                imageUrls: variantInput.imageUrls,
                sku: variantInput.sku || null,
                cost: String(variantInput.cost),
                sellingPrice: String(variantInput.sellingPrice),
                lowStockThreshold: String(variantInput.lowStockThreshold),
                active: variantInput.active,
              });
              const [createdVariant] = await tx
                .insert(retailProductVariants)
                .values(buildValuesInput())
                .returning({ id: retailProductVariants.id });
              variantId = createdVariant.id;
              submittedIds.add(variantId);
            }
            const buildWriteVariantInventoryWithMovementInput = (): InventoryMovementInput => ({
              companyId,
              variantId,
              cost: variantInput.cost,
              previousCost,
              mayEditPurchase: hasRolePermission(req.session.currentRole, "company.privileged"),
              username: req.user?.username ?? null,
              stocks: variantInput.stocks,
              createdBy: defined(req.user, "authenticated user").id,
              referenceType: "retail_product_edit",
              referenceId: String(productId),
              eventPrefix: productEditKey,
            });
            await writeVariantInventoryWithMovement(tx, buildWriteVariantInventoryWithMovementInput());
          }
          const omitted = existingVariants.filter((variant) => !submittedIds.has(variant.id));
          for (const variant of omitted) {
            await tx
              .update(retailProductVariants)
              .set({ active: false, updatedAt: new Date() })
              .where(and(eq(retailProductVariants.id, variant.id), eq(retailProductVariants.companyId, companyId)));
          }
        });

        const [product] = await loadProducts(companyId, productId);
        res.json(product);
      } catch (error) {
        res.status(error instanceof RetailStockConflictError ? 409 : 400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function updateRetailSellingPrice(
  res: Response,
  companyId: number,
  productId: number,
  price: { variantId: number; sellingPrice: number; expectedSellingPrice: number }
) {
  const { variantId, sellingPrice, expectedSellingPrice } = price;
  const [updated] = await db
    .update(retailProductVariants)
    .set({ sellingPrice: String(sellingPrice), updatedAt: new Date() })
    .where(
      and(
        eq(retailProductVariants.id, variantId),
        eq(retailProductVariants.productId, productId),
        eq(retailProductVariants.companyId, companyId),
        eq(retailProductVariants.sellingPrice, String(expectedSellingPrice))
      )
    )
    .returning({ sellingPrice: retailProductVariants.sellingPrice });
  if (!updated)
    return res
      .status(409)
      .json({ message: "Variant is unavailable or its price has changed. Refresh inventory and try again." });
  return res.json({ sellingPrice: Number(updated.sellingPrice) });
}
