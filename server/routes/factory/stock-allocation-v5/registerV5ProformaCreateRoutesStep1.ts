// Extracted from ./proforma-create.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { customerProformas, customerProformaLines, customerOrders, customerOrderExpectedLines } from "@shared/schema";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { normalizeProformaDestination } from "../customer-proformas/destination";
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

export function registerV5ProformaCreateRoutesStep1(app: Express) {
  // ── POST /api/factory/v5/proforma-with-loading ──────────────────────────
  // Body: { customerId, name, isActive, lines[], sendToLoading, containerNames[] }
  app.post(
    "/api/factory/v5/proforma-with-loading",
    requireAuth,
    validateRequest(proformaWithLoadingInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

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

          // Resolve initial prices on the server too: a slow catalog/price-list
          // response must not make newly created proformas silently cost zero.
          // Agreed rates are scoped to this customer AND destination; catalogue
          // selling price is only the fallback. A truly unpriced article stays 0.
          const pricingRows = resultRows(
            await tx.execute(sql`
          SELECT fbp.article_code, fbp.code, fbp.selling_price,
                 cdpl.price_per_bale AS agreed_price
          FROM factory_bale_products fbp
          LEFT JOIN customer_destination_price_lists cdpl
            ON cdpl.company_id = fbp.company_id
           AND cdpl.customer_id = ${Number(customerId)}
           AND cdpl.destination = ${destination}
           AND upper(trim(cdpl.article_code)) = upper(trim(fbp.article_code))
          WHERE fbp.company_id = ${companyId}
            AND fbp.deleted_at IS NULL
        `)
          );
          const pricingByArticle = new Map<string, { catalog: string; agreed: string | null }>();
          for (const row of pricingRows) {
            const entry = {
              catalog: String(row.selling_price ?? "0"),
              agreed: row.agreed_price == null ? null : String(row.agreed_price),
            };
            if (row.article_code) pricingByArticle.set(String(row.article_code).trim().toUpperCase(), entry);
            if (row.code) pricingByArticle.set(String(row.code).trim().toUpperCase(), entry);
          }
          const lineValues = validLines.map((l) => {
            const existing = pricingByArticle.get(String(l.articleCode).trim().toUpperCase());
            const supplied = Number(l.pricePerBale ?? 0);
            const agreed = existing?.agreed == null ? null : Number(existing.agreed);
            const catalog = Number(existing?.catalog ?? 0);
            const price =
              l.pricingMode === "per_kg"
                ? (l.pricePerBale ?? "0")
                : Number.isFinite(supplied) && supplied > 0
                  ? l.pricePerBale
                  : agreed !== null && Number.isFinite(agreed)
                    ? String(agreed)
                    : Number.isFinite(catalog) && catalog > 0
                      ? String(catalog)
                      : "0";
            return {
              proformaId: proforma.id,
              articleCode: l.articleCode,
              productName: l.productName,
              quantity: parseInt(l.quantity),
              pricePerBale: String(price),
              productionPricePerBale: String(l.productionPricePerBale ?? "0"),
              pricingMode: l.pricingMode ?? "per_bale",
              pricePerKg:
                l.pricingMode === "per_kg" && l.pricePerKg != null && l.pricePerKg !== "" ? String(l.pricePerKg) : null,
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
