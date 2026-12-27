// Extracted from ./factoryTransporterRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendHttpError } from "../../../lib/httpHandlers";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryTransporters } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { parseMoneyInput, toMoney } from "../../../lib/money";
import { factorySessionActor } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { PostingValidationError } from "../../../services/accounting/postingValidationError";
import {
  clientRequestId,
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { addTransporterPayment } from "../../../services/factory/transporter/addTransporterPayment";
import { addTransporterCharge } from "../../../services/factory/transporter/addTransporterCharge";

const updateTransporterInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    name: z.string().min(1).optional(),
    phone: z.string().optional(),
    notes: z.string().optional(),
  }),
} satisfies RequestSchemas;
// Amounts arrive as strings from the form; parseMoneyInput reads the string form.
const transactionAmount = z.union([z.string(), z.number()]).transform((v) => String(v));
const chargeInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    amount: transactionAmount,
    txDate: z.string().min(1),
    description: z.string().optional(),
    expenseAccountId: z.number(),
    clientRequestId,
  }),
} satisfies RequestSchemas;
const paymentInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    amount: transactionAmount,
    txDate: z.string().min(1),
    description: z.string().optional(),
    cashAccountId: z.number(),
    clientRequestId,
  }),
} satisfies RequestSchemas;

export function getCompanyId(req: Request): number | null {
  return resolveActiveCompanyId(req);
}

export function registerTransporterWriteRoutes(app: Express) {
  // ── UPDATE transporter ──
  app.patch(
    "/api/factory/transporters/:id",
    requireAuth,
    validateRequest(updateTransporterInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, updateTransporterInput);
        const { id } = params;
        const { name, phone, notes } = body;

        // Every field is optional, so a body with none of them reached drizzle as
        // .set({}) — which throws "No values to set" and surfaced as a 500.
        const updates = {
          ...(name !== undefined && { name }),
          ...(phone !== undefined && { phone }),
          ...(notes !== undefined && { notes }),
        };
        if (Object.keys(updates).length === 0) {
          return res.status(400).json({ message: "No fields to update" });
        }

        const [updated] = await db
          .update(factoryTransporters)
          .set(updates)
          .where(and(eq(factoryTransporters.id, id), eq(factoryTransporters.companyId, companyId)))
          .returning();

        if (!updated) return res.status(404).json({ message: "Transporter not found" });
        res.json(updated);
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  // ── RECORD CHARGE (Dr Expense / Cr Transporter Account) ──
  app.post(
    "/api/factory/transporters/:id/charges",
    requireAuth,
    validateRequest(chargeInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, chargeInput);
        const transporterId = params.id;
        const { amount, txDate, description, expenseAccountId } = body;

        const [transporter] = await db
          .select()
          .from(factoryTransporters)
          .where(and(eq(factoryTransporters.id, transporterId), eq(factoryTransporters.companyId, companyId)));
        if (!transporter) return res.status(404).json({ message: "Transporter not found" });

        const narration = description || `Transport charge - ${transporter.name}`;
        const postedAmount = (parseMoneyInput(amount) ?? toMoney(0)).toDecimalPlaces(2);
        if (postedAmount.lessThanOrEqualTo(0))
          return res.status(400).json({ message: "Amount must be a positive number" });

        const tx = await addTransporterCharge({
          companyId,
          transporterId,
          postedAmount,
          txDate,
          narration,
          expenseAccountId,
          transporter,
          postingActor: factorySessionActor(req),
        });

        res.json(tx);
      } catch (e: unknown) {
        if (e instanceof PostingValidationError) return res.status(400).json({ message: e.message, code: e.code });
        sendHttpError(res, e);
      }
    }
  );

  // ── RECORD PAYMENT (Dr Transporter Account / Cr Cash) ──
  app.post(
    "/api/factory/transporters/:id/payments",
    requireAuth,
    validateRequest(paymentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, paymentInput);
        const transporterId = params.id;
        const { amount, txDate, description, cashAccountId } = body;

        const [transporter] = await db
          .select()
          .from(factoryTransporters)
          .where(and(eq(factoryTransporters.id, transporterId), eq(factoryTransporters.companyId, companyId)));
        if (!transporter) return res.status(404).json({ message: "Transporter not found" });

        const narration = description || `Payment to transporter - ${transporter.name}`;
        const postedAmount = (parseMoneyInput(amount) ?? toMoney(0)).toDecimalPlaces(2);
        if (postedAmount.lessThanOrEqualTo(0))
          return res.status(400).json({ message: "Amount must be a positive number" });

        const tx = await addTransporterPayment({
          companyId,
          transporterId,
          postedAmount,
          txDate,
          narration,
          cashAccountId,
          transporter,
          postingActor: factorySessionActor(req),
        });

        res.json(tx);
      } catch (e: unknown) {
        if (e instanceof PostingValidationError) return res.status(400).json({ message: e.message, code: e.code });
        sendHttpError(res, e);
      }
    }
  );
}
