/**
 * factoryStockAllocationV5Routes: V5ProformaCreate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getClientDate } from "../../../lib/dateUtils";
import { customerProformas, customerProformaLines, customerOrders, customerOrderExpectedLines } from "@shared/schema";
import { eq, sql, and } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { acquireProformaCapacityTransactionLock } from "../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { guardProformaOrderCreation } from "../../../services/factory/customer-orders/proformaCapacityWriteGuards";
import { z } from "zod";
import {
  emptyQuery,
  stringParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { registerV5ProformaWithLoadingRoute, numberOrString } from "./registerV5ProformaWithLoadingRoute";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const addContainersInput = {
  params: z.strictObject({ proformaId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ containerNames: z.array(numberOrString.nullable()).optional() }),
} satisfies RequestSchemas;

export function registerV5ProformaCreateRoutes(app: Express) {
  registerV5ProformaWithLoadingRoute(app);

  // ── POST /api/factory/v5/proforma/:proformaId/add-containers ─────────────
  // Adds new DRAFT containers to an existing active proforma.
  // Creates customer_orders + customer_order_expected_lines for each new container.
  // Does NOT touch existing containers or their expected lines.
  // V5 guard: proformaIdUsed IS NOT NULL (all created orders are V5 by construction)
  app.post(
    "/api/factory/v5/proforma/:proformaId/add-containers",
    requireAuth,
    validateRequest(addContainersInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const proformaId = parseInt(validatedInput(req, addContainersInput).params.proformaId);
        if (!proformaId || isNaN(proformaId)) return res.status(400).json({ message: "Invalid proformaId" });

        let { containerNames } = req.body;
        if (!Array.isArray(containerNames) || containerNames.length === 0) {
          return res.status(400).json({ message: "containerNames must be a non-empty array" });
        }

        // Trim names
        containerNames = (containerNames as unknown[]).map((n) => String(n ?? "").trim());

        // Reject empty names
        if (containerNames.some((n: string) => !n)) {
          return res.status(400).json({ message: "Container names must not be empty" });
        }

        // Reject duplicates within the request
        const uniqueInReq = new Set(containerNames);
        if (uniqueInReq.size !== containerNames.length) {
          const seen = new Set<string>();
          const dupes = containerNames.filter((n: string) => seen.size === seen.add(n).size);
          return res
            .status(400)
            .json({ message: `Duplicate container names in request: ${Array.from(new Set(dupes)).join(", ")}` });
        }

        // Confirm proforma exists for this company and is active
        const [proforma] = await db
          .select()
          .from(customerProformas)
          .where(and(eq(customerProformas.id, proformaId), eq(customerProformas.companyId, companyId)));
        if (!proforma) return res.status(404).json(apiError("PROFORMA_NOT_FOUND"));
        if (!proforma.isActive) return res.status(400).json({ message: "Proforma is not active" });

        // Reject names that already exist in customer_orders for this proforma (any status,
        // including CANCELLED — prefer strict rejection to avoid confusion)
        const existingOrdersRaw = await db.execute(
          sql`SELECT container_number FROM customer_orders
            WHERE proforma_id_used = ${proformaId}
              AND container_number IS NOT NULL`
        );
        const existingNames = new Set(
          resultRows(existingOrdersRaw).map((r) => String(r.container_number ?? "").trim())
        );
        const conflicting = containerNames.filter((n: string) => existingNames.has(n));
        if (conflicting.length > 0) {
          return res
            .status(400)
            .json({ message: `Container name(s) already exist under this proforma: ${conflicting.join(", ")}` });
        }

        // Fetch current proforma lines — used to create expected_lines for each new container
        const proformaLines = await db
          .select()
          .from(customerProformaLines)
          .where(eq(customerProformaLines.proformaId, proformaId));

        const result = await db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
          // Capacity is re-checked under the proforma lock inside the same
          // transaction that inserts the containers. Checking it outside let two
          // add-containers calls on one proforma each see the last free slot.
          await acquireProformaCapacityTransactionLock(tx, { companyId, proformaId });
          const guard = await guardProformaOrderCreation(tx, {
            companyId,
            proformaId,
            customerId: proforma.customerId,
          });
          if (!guard.allowed) return { ok: false, rejection: guard } as const;

          const today = getClientDate(req);
          const orderValues = containerNames.map((containerName: string) => ({
            companyId,
            customerId: proforma.customerId,
            orderDate: today,
            proformaIdUsed: proformaId,
            containerNumber: containerName,
            status: "DRAFT",
            subtotalBales: "0",
            freightAmount: "0",
            otherChargesTotal: "0",
            grandTotal: "0",
            totalQtyBales: 0,
          }));
          const createdOrders = await tx.insert(customerOrders).values(orderValues).returning();

          // Phase B: Insert one expected line per (container × proforma line).
          // This locks in the expected qty at order creation time.
          // Existing containers and their expected lines are not touched.
          // V5 guard: proformaIdUsed IS NOT NULL (all createdOrders are V5 by construction)
          const expectedLineValues = [];
          for (const order of createdOrders) {
            for (const line of proformaLines) {
              expectedLineValues.push({
                companyId,
                orderId: order.id,
                proformaId: proformaId,
                proformaLineId: line.id,
                articleCode: line.articleCode,
                productName: line.productName,
                expectedQty: Number(line.quantity),
              });
            }
          }
          if (expectedLineValues.length > 0) {
            await tx.insert(customerOrderExpectedLines).values(expectedLineValues);
          }

          return { ok: true, orders: createdOrders, expectedLinesCreated: expectedLineValues.length } as const;
        });

        if (!result.ok) return res.status(result.rejection.status).json(result.rejection.body);

        res.json({
          added: containerNames.length,
          orders: result.orders,
          expectedLinesCreated: result.expectedLinesCreated,
        });
      } catch (err: unknown) {
        logger.error("[V5] add-containers error:", { error: err });
        res.status(400).json({ message: getErrorMessage(err) });
      }
    }
  );
}
