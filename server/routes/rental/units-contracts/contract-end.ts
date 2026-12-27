/**
 * rentalUnitsContractsRoutes: RentalContractEnd endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { RentalRoutesContext } from "./_helpers";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { getCompanyId, findOrCreateLedgerAccount } from "../shared";
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, ne, sql } from "drizzle-orm";
import { propertyUnits, propertyContracts, propertyPayments } from "@shared/schema";
import {
  postErpVoucherTx,
  sessionPostingActor,
} from "../../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { nextGuaranteeVoucherNumberTx } from "../../../services/rental/shared/guarantee-number";
import { logAudit } from "../../helpers/_helpers";
import { parseMoneyInput } from "../../../lib/money";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { endContractInput } from "../rentalWriteRouteSchemas";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

type Contract = typeof propertyContracts.$inferSelect;

/**
 * Post the guarantee refund voucher. Tenant (ERP, Factory): the guarantee comes back,
 * Dr Cash / Cr Security Deposits Paid. Landlord (Properties): the deposit is returned,
 * Dr Tenant Deposits / Cr Cash. One refund per contract end: the handler claims the
 * contract row with a status-conditional UPDATE, so an ENDED contract is never ended
 * again (a repeat would log a second refund and audit an ACTIVE -> ENDED change that
 * never happened), and concurrent requests cannot both pass.
 */
async function postGuaranteeRefundVoucherTx(
  tx: DbTransaction,
  input: {
    req: Request;
    contract: Contract;
    tenantPays: boolean;
    cashAccountId: number;
    refund: { amount: string; date: string; narration: string };
  }
): Promise<void> {
  const { req, contract, tenantPays, cashAccountId } = input;
  const { amount, date, narration } = input.refund;
  const { companyId, id } = contract;
  const depositAccountId = tenantPays
    ? await findOrCreateLedgerAccount(tx, companyId, "Security Deposits Paid", "Asset", "SEC-DEP-PAID")
    : await findOrCreateLedgerAccount(tx, companyId, "Tenant Deposits", "Liability", "TENANT-DEP", undefined, id);
  const [debitAccountId, creditAccountId] = tenantPays
    ? [cashAccountId, depositAccountId]
    : [depositAccountId, cashAccountId];
  await postErpVoucherTx(tx, {
    companyId,
    voucherType: tenantPays ? "Receipt" : "Payment",
    voucherDate: date,
    description: narration,
    currency: contract.currency || "USD",
    lines: [
      { ledgerAccountId: debitAccountId, debit: amount, narration },
      { ledgerAccountId: creditAccountId, credit: amount, narration },
    ],
    voucherNumber: await nextGuaranteeVoucherNumberTx(tx, { companyId, contractId: id, kind: "GUAR-REFUND" }),
    source: { type: "rental-guarantee-refund", id },
    actor: sessionPostingActor(req, "Guarantee refund on contract end"),
  });
}

export function registerRentalContractEndRoutes(app: Express, ctx: RentalRoutesContext) {
  const { module, urlPrefix } = ctx;
  // ── END CONTRACT ──
  app.post(
    `${urlPrefix}/contracts/:id/end`,
    requireAuth,
    validateRequest(endContractInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const {
          params: { id },
          body: { endDate, notes, refundGuarantee, refundAmount, refundCashAccountId, refundNotes },
        } = validatedInput(req, endContractInput);

        const [contract] = await db
          .select()
          .from(propertyContracts)
          .where(
            and(
              eq(propertyContracts.id, id),
              eq(propertyContracts.companyId, companyId),
              eq(propertyContracts.module, module)
            )
          );
        if (!contract) return res.status(404).json({ message: "Contract not found" });

        const [unit] = await db.select().from(propertyUnits).where(eq(propertyUnits.id, contract.unitId));
        const unitLabel = unit ? `${unit.locationGroup}/${unit.unitNumber}` : `Unit#${contract.unitId}`;
        const tenantSuffix =
          module === "PROPERTIES" && contract.tenantName.trim() ? ` - Tenant: ${contract.tenantName.trim()}` : "";
        const tenantPays = module === "ERP" || module === "FACTORY";

        const ended = await db.transaction(async (tx) => {
          const [claimed] = await tx
            .update(propertyContracts)
            .set({
              status: "ENDED",
              endDate: endDate,
              notes: notes ? `${contract.notes ? contract.notes + "\n" : ""}END: ${notes}` : contract.notes,
            })
            .where(and(eq(propertyContracts.id, id), ne(propertyContracts.status, "ENDED")))
            .returning({ id: propertyContracts.id });
          if (!claimed) return false; // already ENDED: see claim note above the handler

          const end = new Date(endDate);
          const ey = end.getUTCFullYear(),
            em = end.getUTCMonth() + 1;
          await tx.execute(sql`
          DELETE FROM property_monthly_ledger
          WHERE contract_id = ${id} AND paid_amount = 0
            AND ((year > ${ey}) OR (year = ${ey} AND month > ${em}))
        `);

          // ── Optional: refund remaining guarantee to tenant ──
          if (refundGuarantee && refundAmount && parseMoneyInput(refundAmount)?.gt(0)) {
            const amt = refundAmount;
            const dateStr = endDate;
            const narration = refundNotes
              ? `Guarantee refund on departure - ${unitLabel}${tenantSuffix} - ${refundNotes}`
              : `Guarantee refund on departure - ${unitLabel}${tenantSuffix}`;

            if (refundCashAccountId) {
              await postGuaranteeRefundVoucherTx(tx, {
                req,
                contract,
                tenantPays,
                cashAccountId: refundCashAccountId,
                refund: { amount: amt, date: dateStr, narration },
              });
            }

            // Record in payments log as a guarantee activity (ledgerRowId: null so it shows in guarantee section)
            await tx.insert(propertyPayments).values({
              companyId,
              module,
              contractId: contract.id,
              unitId: contract.unitId,
              ledgerRowId: null,
              cashAccountId: refundCashAccountId ?? null,
              voucherId: null,
              amount: amt,
              paymentDate: dateStr,
              forYear: new Date(dateStr).getUTCFullYear(),
              forMonth: new Date(dateStr).getUTCMonth() + 1,
              notes: `[Guarantee refund] ${narration}`,
            });
          }
          // Phase 21 (B): the end-of-contract audit commits with it.
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "update",
              tableName: "property_contracts",
              recordId: id,
              recordIdentifier: `Contract#${id}`,
              changes: { status: { old: "ACTIVE", new: "ENDED" }, endDate: { old: null, new: endDate } },
            },
            tx
          );
          return true;
        });

        if (!ended) return res.status(409).json({ message: "Contract is already ended" });
        res.json({ ok: true });
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );
}
