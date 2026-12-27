// Extracted from ./proforma-create.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { customerProformas, customerProformaLines, customerOrders, customerOrderExpectedLines } from "@shared/schema";
import { normalizeProformaDestination } from "../customer-proformas/destination";
import { loadProformaPriceDefaults } from "../../../services/factory/customer-proformas/proformaPriceDefaults";
import { normalizeFactoryPriceCode, resolveFactoryProformaPricing } from "@shared/factoryPriceFallback";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

export const numberOrString = z.union([z.number(), z.string()]);

// The handlers keep their own required-field checks and messages; lines
// without an articleCode, productName or positive quantity are filtered out.
const proformaWithLoadingInput = {
  query: emptyQuery,
  body: z.strictObject({
    customerId: numberOrString.nullable().optional(),
    name: z.string().nullable().optional(),
    destination: z.string().nullable().optional(),
    isActive: z.boolean().nullable().optional(),
    lines: z
      .array(
        z.strictObject({
          articleCode: z.string().nullable().optional(),
          productName: z.string().nullable().optional(),
          quantity: numberOrString.nullable().optional(),
          pricePerBale: numberOrString.nullable().optional(),
          productionPricePerBale: numberOrString.nullable().optional(),
          pricingMode: z.string().nullable().optional(),
          pricePerKg: numberOrString.nullable().optional(),
        })
      )
      .optional(),
    sendToLoading: z.boolean().nullable().optional(),
    containerNames: z.array(z.string().nullable()).nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerV5ProformaWithLoadingRoute(app: Express) {
  // ── POST /api/factory/v5/proforma-with-loading ──────────────────────────
  // Body: { customerId, name, isActive, lines[], sendToLoading, containerNames[] }
  app.post(
    "/api/factory/v5/proforma-with-loading",
    requireAuth,
    validateRequest(proformaWithLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const {
          customerId,
          name,
          destination: rawDestination,
          isActive,
          lines,
          sendToLoading,
          containerNames,
        } = req.body;
        const destination = normalizeProformaDestination(rawDestination);
        if (!destination) return res.status(400).json({ message: "A destination is required for every new proforma" });

        if (!customerId || !name || !Array.isArray(lines) || lines.length === 0) {
          return res.status(400).json({ message: "customerId, name, and at least one line are required" });
        }
        const validLines = lines.filter((l) => l.articleCode && l.productName && parseInt(l.quantity) > 0);
        if (validLines.length === 0) {
          return res
            .status(400)
            .json({ message: "At least one line must have articleCode, productName, and quantity > 0" });
        }

        const names: string[] = Array.isArray(containerNames) ? containerNames.filter(Boolean) : [];

        const result = await db.transaction(async (tx) => {
          const [proforma] = await tx
            .insert(customerProformas)
            .values({ companyId, customerId: Number(customerId), name, destination, isActive: isActive ?? false })
            .returning();

          // Apply the same fallback used when adding, importing or editing lines.
          const pricingByArticle = await loadProformaPriceDefaults(tx, {
            companyId,
            customerId: Number(customerId),
            destination,
          });
          const lineValues = validLines.map((l) => {
            const pricing = resolveFactoryProformaPricing(
              l,
              pricingByArticle.get(normalizeFactoryPriceCode(l.articleCode)) ?? {}
            );
            return {
              proformaId: proforma.id,
              articleCode: l.articleCode,
              productName: l.productName,
              quantity: parseInt(l.quantity),
              productionPricePerBale: String(l.productionPricePerBale ?? "0"),
              ...pricing,
            };
          });
          const insertedLines = await tx.insert(customerProformaLines).values(lineValues).returning();

          let createdOrders: (typeof customerOrders.$inferSelect)[] = [];
          if (sendToLoading && names.length > 0) {
            const today = getClientDate(req);
            const orderValues = names.map((containerName: string) => ({
              companyId,
              customerId: Number(customerId),
              orderDate: today,
              proformaIdUsed: proforma.id,
              containerNumber: containerName,
              destination,
              status: "DRAFT",
              subtotalBales: "0",
              freightAmount: "0",
              otherChargesTotal: "0",
              grandTotal: "0",
              totalQtyBales: 0,
            }));
            createdOrders = await tx.insert(customerOrders).values(orderValues).returning();

            // Phase B: Insert one expected line per (container × proforma line).
            // These lock in the expected quantity at order creation time.
            // V5 guard: proformaIdUsed IS NOT NULL (all createdOrders are V5 by construction)
            const expectedLineValues = [];
            for (const order of createdOrders) {
              for (const line of insertedLines) {
                expectedLineValues.push({
                  companyId,
                  orderId: order.id,
                  proformaId: proforma.id,
                  proformaLineId: line.id,
                  articleCode: line.articleCode,
                  productName: line.productName,
                  expectedQty: line.quantity,
                });
              }
            }
            if (expectedLineValues.length > 0) {
              await tx.insert(customerOrderExpectedLines).values(expectedLineValues);
            }
          }

          return { proforma, lines: insertedLines, orders: createdOrders };
        });

        res.json(result);
      } catch (err: unknown) {
        logger.error("[V5] proforma-with-loading error:", { error: err });
        res.status(400).json({ message: getErrorMessage(err) });
      }
    }
  );
}
