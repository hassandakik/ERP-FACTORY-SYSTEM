import type { Express, Response } from "express";

import { requireAuth, requireNonPOS } from "../../auth";
import { getErrorMessage } from "../../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { z } from "zod";
import { sellLinkedContainer } from "../../services/intercompany/postLinkedContainerSale";
import { IntercompanyEditError } from "../../services/intercompany/tradeSync";
import { insertContainerSaleSchema } from "@shared/schema";
import { getActiveCustomerCompanyId } from "../customers/customerRequestContext";
import { parseCustomerId } from "../../services/customers/customerInput";
import { ContainerSaleRouteError, containerSalesService } from "../../services/containers/containerSalesService";

function sendContainerSaleError(res: Response, error: unknown, fallbackStatus: number): Response {
  const statusCode =
    error instanceof ContainerSaleRouteError
      ? error.statusCode
      : error instanceof IntercompanyEditError
        ? error.status
        : fallbackStatus;
  return res.status(statusCode).json({ message: getErrorMessage(error) });
}

// companyId comes from the session; the service re-parses the body with it.
const createContainerSaleInput = {
  query: emptyQuery,
  body: insertContainerSaleSchema
    .omit({ companyId: true })
    .extend({
      linkedTrade: z
        .strictObject({
          tradeId: z.number().int().positive(),
          expectedVersion: z.number().int().positive(),
          receiptId: z.number().int().positive(),
        })
        .optional(),
    })
    .strict(),
} satisfies RequestSchemas;

export function registerContainerSalesRoutes(app: Express) {
  app.get("/api/container-sales", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = getActiveCustomerCompanyId(req);
      return res.json(await containerSalesService.list(companyId));
    } catch (error: unknown) {
      return sendContainerSaleError(res, error, 500);
    }
  });

  app.get("/api/container-sales/customer/:customerId", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = getActiveCustomerCompanyId(req);
      const customerId = parseCustomerId(req.params.customerId);
      return res.json(await containerSalesService.listByCustomer(customerId, companyId));
    } catch (error: unknown) {
      return sendContainerSaleError(res, error, 500);
    }
  });

  app.post(
    "/api/container-sales",
    requireAuth,
    requireNonPOS,
    validateRequest(createContainerSaleInput),
    async (req, res) => {
      try {
        const companyId = getActiveCustomerCompanyId(req);
        const { linkedTrade, ...body } = createContainerSaleInput.body.parse(req.body);
        if (linkedTrade) {
          if (
            !req.session.userId ||
            body.currency !== "USD" ||
            body.voucherId !== undefined ||
            (body.paymentStatus !== undefined && body.paymentStatus !== "PENDING") ||
            (body.paidAmount !== undefined && Number(body.paidAmount) !== 0) ||
            body.invoiceNumber !== undefined
          )
            throw new ContainerSaleRouteError(400, "Linked sale must create a new unpaid USD invoice");
          const sale = await sellLinkedContainer(
            {
              ...linkedTrade,
              containerId: body.containerId,
              customerId: body.customerId,
              saleDate: body.saleDate,
              commission: body.commission,
              commissionAccountId: body.commissionAccountId,
              containerCost: body.containerCost,
              totalAmount: body.totalAmount,
              reason: body.notes,
            },
            {
              initiatingCompanyId: companyId,
              actorUserId: req.session.userId,
              actorRole: req.session.currentRole ?? "",
            }
          );
          return res.status(201).json(sale);
        }
        const sale = await containerSalesService.create(companyId, body, {
          userId: req.session.userId ?? null,
          username: req.session.username || "unknown",
          reason: "Container sale",
        });
        return res.status(201).json(sale);
      } catch (error: unknown) {
        return sendContainerSaleError(res, error, 400);
      }
    }
  );
}
