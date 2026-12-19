import type { Express } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { posShifts, retailCashMovements } from "@shared/schema";
import { requireAuth } from "../auth";
import { db } from "../db";
import { getErrorMessage, HttpError } from "../lib/httpHandlers";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../lib/validateRequest";
import { closedPeriodErrorResponse } from "../lib/closedPeriodError";
import {
  RETAIL_CASH_AMOUNT_CENTS_MESSAGE,
  RETAIL_CASH_REASON_CODE,
  RetailCashReasonUnmappedError,
  assertRetailCashReasonPostableTx,
  isCashAmountInCents,
  postRetailCashMovementTx,
} from "../services/retail/retail-cash-journal/retailCashJournal";
import { registerRetailLedgerRoutes } from "./stock/retailLedgerRoutes";
import { currentUserId, requireRetailCompany } from "./pos/retailPosContext";
import { RetailAccountConflictError } from "../services/retail/retail-financial/retailFinancialService";
import { writeAuditEvent } from "../services/audit";
import { parseMoneyInput, toMoney } from "../lib/money";
import { getRetailShiftSummary } from "../services/retail/retailFinancialQueries";
import { registerRetailFinancialSettingsRoutes, loadAuthorizedShift } from "./registerRetailFinancialSettingsRoutes";

/** A positive amount up to 1,000,000,000, read exactly (never through a float). */
const exactAmountSchema = z.union([z.number(), z.string().trim()]).transform((value, ctx) => {
  const parsed =
    typeof value === "string" ? (/^\d+(\.\d+)?$/.test(value) ? parseMoneyInput(value) : null) : parseMoneyInput(value);
  if (!parsed) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid amount" });
    return z.NEVER;
  }
  if (!parsed.gt(0) || parsed.gt(1000000000)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Amount must be positive and at most 1,000,000,000" });
    return z.NEVER;
  }
  return parsed.toDecimalPlaces(6);
});

const cashMovementSchema = z.object({
  movementType: z.enum(["cash_in", "cash_out"]),
  amount: exactAmountSchema,
  reason: z.string().trim().min(2).max(500),
  // Wave 17 (D): chooses the counter-account; a movement without one is "other" (refused until mapped).
  reasonCode: z.string().trim().regex(RETAIL_CASH_REASON_CODE).optional(),
  idempotencyKey: z.string().trim().min(8).max(191),
});

// Shape only: cashMovementSchema still parses the amount exactly in the handler.
const cashMovementInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    movementType: z.enum(["cash_in", "cash_out"]),
    amount: z.union([z.number(), z.string()]),
    reason: z.string(),
    reasonCode: z.string().optional(),
    idempotencyKey: z.string(),
  }),
} satisfies RequestSchemas;

export function registerRetailFinancialRoutes(app: Express): void {
  registerRetailFinancialSettingsRoutes(app);
  app.post(
    "/api/pos/retail/shifts/:id/cash-movements",
    requireAuth,
    validateRequest(cashMovementInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const shiftId = validatedInput(req, cashMovementInput).params.id;
        const shift = await loadAuthorizedShift(companyId, shiftId, req.user);
        if (shift.status !== "open") return res.status(409).json({ message: "Shift is already closed" });
        const body = cashMovementSchema.parse(req.body);
        if (!isCashAmountInCents(body.amount))
          return res.status(400).json({ message: RETAIL_CASH_AMOUNT_CENTS_MESSAGE });
        const resolveReasonCode = () => body.reasonCode ?? "other";
        const reasonCode = resolveReasonCode();
        const userId = currentUserId(req);
        const resolveUsername = () => req.user?.username ?? req.session.username ?? "unknown";
        const username = resolveUsername();
        // Shared lock on the shift: closeShift locks it FOR UPDATE, so a movement either
        // commits before the close totals are read or sees the shift closed.
        const result = await db.transaction(async (tx) => {
          const [locked] = await tx
            .select({ status: posShifts.status })
            .from(posShifts)
            .where(and(eq(posShifts.id, shiftId), eq(posShifts.companyId, companyId)))
            .for("share");
          if (locked?.status !== "open") return null;
          const [created] = await tx
            .insert(retailCashMovements)
            .values({
              companyId,
              locationId: shift.locationId,
              shiftId,
              movementType: body.movementType,
              amount: body.amount.toFixed(6),
              reason: body.reason,
              reasonCode,
              idempotencyKey: body.idempotencyKey,
              createdBy: userId,
            })
            .onConflictDoNothing({ target: [retailCashMovements.companyId, retailCashMovements.idempotencyKey] })
            .returning();
          // Wave 17 (D): journalled in the movement's transaction (shift cash against the
          // reason's account); an unmapped reason refuses the movement and nothing is written.
          let voucherId: number | null = null;
          if (created) {
            const target = await assertRetailCashReasonPostableTx(tx, companyId, reasonCode, body.movementType);
            voucherId = await postRetailCashMovementTx(tx, {
              companyId,
              shift: { id: shiftId, locationId: shift.locationId, cashAccountId: shift.cashAccountId ?? null },
              movement: {
                id: created.id,
                movementType: body.movementType,
                amount: body.amount,
                reason: body.reason,
              },
              target,
              actor: { userId, username },
            });
          }
          // Audited in the movement's transaction (wave 17 C); a replay writes nothing.
          if (created) {
            await writeAuditEvent(
              {
                userId,
                username,
                companyId,
                action: "create",
                tableName: "retail_cash_movements",
                recordId: created.id,
                recordIdentifier: `shift ${shiftId} ${body.movementType}`,
                changes: {
                  movement: {
                    new: {
                      shiftId,
                      locationId: shift.locationId,
                      movementType: body.movementType,
                      amount: String(created.amount),
                      reason: body.reason,
                      reasonCode,
                      voucherId,
                    },
                  },
                },
              },
              tx
            );
          }
          const row =
            created ??
            (
              await tx
                .select()
                .from(retailCashMovements)
                .where(
                  and(
                    eq(retailCashMovements.companyId, companyId),
                    eq(retailCashMovements.idempotencyKey, body.idempotencyKey)
                  )
                )
                .limit(1)
            )[0];
          return { created, row };
        });
        if (!result) return res.status(409).json({ message: "Shift is already closed" });
        const { created, row } = result;
        if (!row) throw new Error("Cash movement retry could not be resolved");
        const hasCashMovementIdempotencyKey = () => !created && mismatchesShiftMovement(row, shiftId, body, reasonCode);
        if (hasCashMovementIdempotencyKey()) {
          return res.status(409).json({ message: "Cash movement idempotency key was reused with different data" });
        }
        const resolveCreated201200 = () => res.status(created ? 201 : 200);
        resolveCreated201200().json({
          replayed: !created,
          movement: row,
          summary: await getRetailShiftSummary(companyId, shiftId),
        });
      } catch (error) {
        if (error instanceof RetailCashReasonUnmappedError) return res.status(409).json(error.body);
        if (error instanceof RetailAccountConflictError) {
          return res.status(409).json({ message: error.message, code: error.code, conflicts: error.conflicts });
        }
        if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        const message = getErrorMessage(error);
        const resolveMessageIncludesOnlyAccess = () => message.includes("only access") ? 403 : 400;
        res.status(resolveMessageIncludesOnlyAccess()).json({ message });
      }
    }
  );
  // Wave 17 (D): cash movement reasons, the Retail inventory opening and its reconciliation.
  registerRetailLedgerRoutes(app);
}

function mismatchesShiftMovement(
  row: { shiftId: number; movementType: string; amount: string; reason: string; reasonCode: string | null },
  shiftId: number,
  body: { movementType: "cash_in" | "cash_out"; amount: import("decimal.js").default; reason: string },
  reasonCode: string
) {
  return (
    row.shiftId !== shiftId ||
    row.movementType !== body.movementType ||
    !toMoney(row.amount).eq(body.amount) ||
    row.reason !== body.reason ||
    (row.reasonCode ?? "other") !== reasonCode
  );
}
