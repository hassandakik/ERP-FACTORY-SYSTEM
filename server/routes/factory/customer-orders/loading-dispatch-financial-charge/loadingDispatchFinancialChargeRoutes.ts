/**
 * Phase 3 — signed dispatch charge drafts and financial preview ONLY.
 * This module must not create invoices, journals, stock movements or payments.
 * Phase 4 owns the actual POST/REVERSAL transition and accounting engine.
 */
import type { Express } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { resultRows } from "../../../../lib/queryResult";
import {
  DispatchFinancialSourceError,
  loadDispatchTripFinancialSource,
} from "../../../../services/factory/dispatchTripFinancialSource";
import {
  accountAcceptsCharge,
  accountAcceptsOffset,
  buildTripChargePreview,
  tripChargeFingerprint,
  validChargeInput,
  type TripChargeRow,
} from "../loadingDispatchFinancialChargeModel";
import { validateRequest } from "../../../../lib/validateRequest";
import {
  createTripChargeInput,
  deleteTripChargeInput,
  updateTripChargeInput,
} from "../shared/loadingDispatchWriteSchemas";
import { requestScope, sendFailure } from "./loadingDispatchFinancialChargeRoutesHelpers";
import {
  fail,
  safeId,
  text,
  loadFinancial,
  relevantRevision,
  loadCharges,
  loadAccounts,
  orderAndTripLock,
  editableFinancial,
  logChange,
  type Account,
} from "../../../../services/factory/customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeHelpers";

const loadingsAccess = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");
const BASE = "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId";

function validateAccounts(input: ReturnType<typeof validChargeInput>, accounts: Account[]): void {
  const own = accounts.find((a) => a.id === input.ledgerAccountId);
  if (!own || !accountAcceptsCharge(input.kind, own.accountType)) {
    fail(400, "LEDGER_ACCOUNT_INVALID", "Select an active, visible ledger account from this Factory company");
  }
  if (input.offsetLedgerAccountId !== null) {
    const offset = accounts.find((a) => a.id === input.offsetLedgerAccountId);
    if (!offset || !accountAcceptsOffset(offset.accountType)) {
      fail(400, "OFFSET_ACCOUNT_INVALID", "Select an active company-owned payable or accrual liability account");
    }
  }
}

function requireFingerprint(body: Record<string, unknown>, charges: TripChargeRow[], sourceFingerprint: string): void {
  if (
    body.expectedChargeFingerprint !== tripChargeFingerprint(charges) ||
    body.expectedSourceFingerprint !== sourceFingerprint
  ) {
    fail(
      409,
      "FINANCIAL_PREVIEW_CHANGED",
      "Trip or charge amounts changed. Refresh the financial preview before saving"
    );
  }
}
function bodyObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(400, "INVALID_BODY", "Invalid charge request");
  }
  return value as Record<string, unknown>;
}

/** List/preview never creates financial rows or mutates the order. */
export function registerFactoryLoadingDispatchFinancialRoutes(app: Express): void {
  app.get(BASE + "/financial-preview", requireAuth, loadingsAccess, async (req, res) => {
    try {
      const scope = await requestScope(req);
      const preview = await db.transaction(async (tx) => {
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
        // The financial table may not exist until the owner runs the final SQL.
        const financial = await loadFinancial(tx, scope);
        const [charges, accounts] = await Promise.all([
          loadCharges(tx, scope, financial),
          loadAccounts(tx, scope.companyId),
        ]);
        let source: Awaited<ReturnType<typeof loadDispatchTripFinancialSource>> | null = null;
        let sourceError: { code: string; message: string } | null = null;
        try {
          source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
        } catch (error) {
          if (!(error instanceof DispatchFinancialSourceError)) throw error;
          sourceError = { code: error.code, message: error.message };
        }
        const totals = source ? buildTripChargePreview(source.goodsSubtotal, charges) : null;
        return {
          status: financial?.status ?? "DRAFT",
          currency: financial?.currency ?? "USD",
          revision: relevantRevision(financial),
          source,
          sourceError,
          totals,
          charges,
          chargeFingerprint: tripChargeFingerprint(charges),
          accounts,
          canEdit: Boolean(source && (!financial || ["DRAFT", "REVERSED"].includes(financial.status))),
          postingEnabled: false,
          postingNotice: "Financial finalization and account posting will be enabled in Phase 4.",
        };
      });
      res.set("Cache-Control", "private, no-store");
      return res.json(preview);
    } catch (error) {
      return sendFailure(res, error);
    }
  });

  app.post(
    BASE + "/financial-charges",
    requireAuth,
    loadingsAccess,
    validateRequest(createTripChargeInput),
    async (req, res) => {
      try {
        const scope = await requestScope(req);
        const body = bodyObject(req.body);
        const charge = validChargeInput(body.charge);
        const result = await db.transaction(async (tx) => {
          await orderAndTripLock(tx, scope);
          const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
          let financial = await editableFinancial(tx, scope);
          const charges = await loadCharges(tx, scope, financial);
          requireFingerprint(body, charges, source.sourceFingerprint);
          const accounts = await loadAccounts(tx, scope.companyId);
          validateAccounts(charge, accounts);
          buildTripChargePreview(source.goodsSubtotal, [
            ...charges,
            { ...charge, id: -1, currency: "USD", revision: relevantRevision(financial), lockedAt: null },
          ]);
          if (!financial) {
            const rows = resultRows(
              await tx.execute(sql`
            INSERT INTO factory_dispatch_trip_financials (company_id, order_id, dispatch_id, status)
            VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId}, 'DRAFT')
            RETURNING id, status, posting_revision AS "postingRevision", currency
          `)
            );
            const row = rows[0];
            financial = {
              id: safeId(row.id),
              status: text(row.status),
              postingRevision: Number(row.postingRevision),
              currency: text(row.currency),
            };
          }
          const inserted = resultRows(
            await tx.execute(sql`
          INSERT INTO factory_dispatch_trip_charges (
            financial_id, company_id, order_id, dispatch_id,
            revision, name, kind, amount, currency,
            ledger_account_id, offset_ledger_account_id, erp_charge_type, notes
          ) VALUES (
            ${financial.id}, ${scope.companyId}, ${scope.orderId}, ${scope.dispatchId},
            ${relevantRevision(financial)}, ${charge.name}, ${charge.kind}, ${charge.amount}, 'USD',
            ${charge.ledgerAccountId}, ${charge.offsetLedgerAccountId}, ${charge.erpChargeType}, ${charge.notes}
          ) RETURNING id
        `)
          );
          await logChange(tx, scope, financial.id, "TRIP_CHARGE_CREATED", {
            chargeId: text(inserted[0]?.id),
            ...charge,
            sourceFingerprint: source.sourceFingerprint,
          });
          return { chargeId: text(inserted[0]?.id) };
        });
        return res.status(201).json(result);
      } catch (error) {
        return sendFailure(res, error);
      }
    }
  );

  app.patch(
    BASE + "/financial-charges/:chargeId",
    requireAuth,
    loadingsAccess,
    validateRequest(updateTripChargeInput),
    async (req, res) => {
      try {
        const scope = await requestScope(req);
        const chargeId = safeId(req.params.chargeId);
        const body = bodyObject(req.body);
        const next = validChargeInput(body.charge);
        await db.transaction(async (tx) => {
          await orderAndTripLock(tx, scope);
          const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
          const financial = await editableFinancial(tx, scope);
          if (!financial) fail(404, "CHARGE_NOT_FOUND", "This trip has no draft financial charges");
          const charges = await loadCharges(tx, scope, financial);
          requireFingerprint(body, charges, source.sourceFingerprint);
          const previous = charges.find((c) => c.id === chargeId && !c.lockedAt);
          if (!previous) fail(404, "CHARGE_NOT_EDITABLE", "Charge is missing or belongs to a locked revision");
          validateAccounts(next, await loadAccounts(tx, scope.companyId));
          buildTripChargePreview(source.goodsSubtotal, [
            ...charges.filter((c) => c.id !== chargeId),
            { ...next, id: chargeId, currency: "USD", revision: previous.revision, lockedAt: null },
          ]);
          const affected = resultRows(
            await tx.execute(sql`
          UPDATE factory_dispatch_trip_charges
             SET name = ${next.name}, kind = ${next.kind}, amount = ${next.amount},
                 ledger_account_id = ${next.ledgerAccountId},
                 offset_ledger_account_id = ${next.offsetLedgerAccountId},
                 erp_charge_type = ${next.erpChargeType}, notes = ${next.notes},
                 updated_at = NOW()
           WHERE financial_id = ${financial.id} AND company_id = ${scope.companyId}
             AND order_id = ${scope.orderId} AND dispatch_id = ${scope.dispatchId}
             AND id = ${chargeId} AND revision = ${relevantRevision(financial)}
             AND locked_at IS NULL RETURNING id
        `)
          );
          if (!affected[0]) fail(409, "CHARGE_CHANGED", "Charge changed; refresh your preview");
          await logChange(tx, scope, financial.id, "TRIP_CHARGE_UPDATED", {
            chargeId,
            previous,
            next,
            sourceFingerprint: source.sourceFingerprint,
          });
        });
        return res.json({ updated: true });
      } catch (error) {
        return sendFailure(res, error);
      }
    }
  );

  app.delete(
    BASE + "/financial-charges/:chargeId",
    requireAuth,
    loadingsAccess,
    validateRequest(deleteTripChargeInput),
    async (req, res) => {
      try {
        const scope = await requestScope(req);
        const chargeId = safeId(req.params.chargeId);
        const body = bodyObject(req.body);
        await db.transaction(async (tx) => {
          await orderAndTripLock(tx, scope);
          const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
          const financial = await editableFinancial(tx, scope);
          if (!financial) fail(404, "CHARGE_NOT_FOUND", "This trip has no draft charges");
          const charges = await loadCharges(tx, scope, financial);
          requireFingerprint(body, charges, source.sourceFingerprint);
          const previous = charges.find((c) => c.id === chargeId && !c.lockedAt);
          if (!previous) fail(404, "CHARGE_NOT_EDITABLE", "Charge is missing or belongs to a locked revision");
          const removed = resultRows(
            await tx.execute(sql`
          DELETE FROM factory_dispatch_trip_charges
           WHERE financial_id = ${financial.id} AND company_id = ${scope.companyId}
             AND order_id = ${scope.orderId} AND dispatch_id = ${scope.dispatchId}
             AND id = ${chargeId} AND revision = ${relevantRevision(financial)}
             AND locked_at IS NULL RETURNING id
        `)
          );
          if (!removed[0]) fail(409, "CHARGE_CHANGED", "Charge changed; refresh your preview");
          await logChange(tx, scope, financial.id, "TRIP_CHARGE_REMOVED", {
            chargeId,
            previous,
            sourceFingerprint: source.sourceFingerprint,
          });
        });
        return res.json({ deleted: true });
      } catch (error) {
        return sendFailure(res, error);
      }
    }
  );
}
