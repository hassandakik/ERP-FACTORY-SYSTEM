import { assertLinkableCompany } from "./assertLinkableCompany";
/**
 * rentalUnitsContractsRoutes: RentalContract endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { RentalRoutesContext } from "./_helpers";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getCompanyId, ensureMonthlyLedgerRows } from "../shared";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { propertyUnits, propertyContracts, insertPropertyContractSchema } from "@shared/schema";
import { logAudit } from "../../helpers/_helpers";
import { requireCreateOnlyVerifiedCreate } from "../../../services/security/createOnlyVerifiedCreates";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { createContractInput, editContractInfoInput, modifyRentInput } from "../rentalWriteRouteSchemas";
import { CompanyAccessError, sendCompanyAccessError } from "../../../security/companyAccessBoundary";
import { getSessionUserId } from "../../../lib/requestContext";
import {
  stableContractTerms,
  HADI_UNLINK_KEEP_HISTORY_MESSAGE,
  isHadiReviewedLinkChange,
} from "../../../services/rental/units-contracts/isHadiReviewedLinkChange";

/**
 * A linked company may later settle the contract's rent, so a contract may
 * only be linked to a company the caller can access: the same companies the
 * contract form offers (GET /api/companies). Linking to none, or to the
 * contract's own company, needs no further check.
 */
export function registerRentalContractRoutes(app: Express, ctx: RentalRoutesContext) {
  const { module, urlPrefix, tag } = ctx;
  // ── START CONTRACT ──
  app.post(
    `${urlPrefix}/contracts`,
    requireAuth,
    requireCreateOnlyVerifiedCreate("rentalContracts"),
    validateRequest(createContractInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const data = insertPropertyContractSchema.parse({ ...req.body, companyId });
        await assertLinkableCompany(req, companyId, data.linkedCompanyId);

        const [unit] = await db
          .select()
          .from(propertyUnits)
          .where(
            and(
              eq(propertyUnits.id, data.unitId),
              eq(propertyUnits.companyId, companyId),
              eq(propertyUnits.module, module)
            )
          );
        if (!unit) return res.status(404).json({ message: "Unit not found" });

        const [existing] = await db
          .select()
          .from(propertyContracts)
          .where(
            and(
              eq(propertyContracts.companyId, companyId),
              eq(propertyContracts.module, module),
              eq(propertyContracts.unitId, data.unitId),
              eq(propertyContracts.status, "ACTIVE")
            )
          );
        if (existing) return res.status(400).json({ message: "Unit already has an active contract" });

        const stableTerms = await stableContractTerms(companyId, data);

        // Phase 21 (B): the contract and its create audit commit together; the
        // monthly ledger rows are still written after commit, as before.
        const created = await db.transaction(async (tx) => {
          const [contractRow] = await tx
            .insert(propertyContracts)
            .values({ ...data, ...stableTerms, module })
            .returning();
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "create",
              tableName: "property_contracts",
              recordId: contractRow.id,
              recordIdentifier: `Contract#${contractRow.id} Unit#${contractRow.unitId}`,
              changes: {
                unitId: { old: null, new: contractRow.unitId },
                rentalAmount: { old: null, new: contractRow.rentalAmount },
                startDate: { old: null, new: contractRow.startDate },
              },
            },
            tx
          );
          return contractRow;
        });
        await ensureMonthlyLedgerRows(created.id);
        res.json(created);
      } catch (e: unknown) {
        if (e instanceof z.ZodError)
          return res.status(400).json({ message: e.issues.map((err) => err.message).join(", ") });
        if (e instanceof CompanyAccessError) return sendCompanyAccessError(res, e);
        logger.error(`${tag} contracts:`, { error: e });
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── MODIFY RENT ──
  app.patch(
    `${urlPrefix}/contracts/:id/rent`,
    requireAuth,
    validateRequest(modifyRentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const {
          params: { id },
          body: { newAmount, effectiveFrom },
        } = validatedInput(req, modifyRentInput);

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

        // Phase 21 (B): the write and its audit commit together.
        await db.transaction(async (tx) => {
          await tx.update(propertyContracts).set({ rentalAmount: newAmount }).where(eq(propertyContracts.id, id));

          const now = new Date();
          let y = now.getUTCFullYear(),
            m = now.getUTCMonth() + 1;
          if (effectiveFrom === "next") {
            m++;
            if (m > 12) {
              m = 1;
              y++;
            }
          }

          await tx.execute(sql`
          UPDATE property_monthly_ledger
          SET expected_amount = ${newAmount}
          WHERE contract_id = ${id} AND paid_amount = 0
            AND ((year > ${y}) OR (year = ${y} AND month >= ${m}))
        `);

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "update",
              tableName: "property_contracts",
              recordId: id,
              recordIdentifier: `Contract#${id} Unit#${contract.unitId}`,
              changes: {
                rentalAmount: { old: contract.rentalAmount ?? null, new: newAmount },
                rentEffectiveFrom: { old: null, new: effectiveFrom },
              },
            },
            tx
          );
        });

        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── EDIT CONTRACT INFO (tenant name + start date) ──
  app.patch(
    `${urlPrefix}/contracts/:id/info`,
    requireAuth,
    validateRequest(editContractInfoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const {
          params: { id },
          body: { tenantName, startDate, guaranteeAmount, guaranteePeriod, isInternal, linkedCompanyId },
        } = validatedInput(req, editContractInfoInput);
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
        if (isHadiReviewedLinkChange(companyId, module, id, linkedCompanyId, contract.linkedCompanyId)) {
          return res.status(409).json({ message: HADI_UNLINK_KEEP_HISTORY_MESSAGE });
        }
        // Re-sending the link already on the contract changes nothing to check.
        if (linkedCompanyId !== contract.linkedCompanyId) await assertLinkableCompany(req, companyId, linkedCompanyId);
        const contractUpdates: Partial<typeof propertyContracts.$inferInsert> = { tenantName, startDate };
        if (guaranteeAmount !== undefined) contractUpdates.guaranteeAmount = guaranteeAmount;
        if (guaranteePeriod !== undefined) contractUpdates.guaranteePeriod = guaranteePeriod;
        if (isInternal !== undefined) contractUpdates.isInternal = isInternal;
        if (linkedCompanyId !== undefined) contractUpdates.linkedCompanyId = linkedCompanyId;
        // Phase 21 (B): the write and its audit commit together.
        await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`rental-contract:${companyId}:${id}`}))`);
          // Re-read under the same lock as payment posting. Date changes on
          // accounted leases require a reviewed period reconciliation.
          const [current] = await tx.select().from(propertyContracts).where(eq(propertyContracts.id, id));
          if (!current) throw new Error("Rental contract no longer exists");
          if (startDate !== current.startDate) {
            const activity = await tx.execute(sql`
              SELECT 1 FROM property_payments WHERE contract_id=${id}
              UNION ALL
              SELECT 1 FROM property_monthly_ledger WHERE contract_id=${id}
                 AND (accrual_voucher_id IS NOT NULL OR voucher_id IS NOT NULL OR paid_amount::numeric<>0)
              LIMIT 1
            `);
            if (activity.rows.length)
              throw Object.assign(
                new Error(
                  "Changing the start date of a lease with payment or accrual history requires a rental allocation reconciliation."
                ),
                { status: 409 }
              );
            const newStart = new Date(startDate);
            await tx.execute(sql`
              DELETE FROM property_monthly_ledger WHERE contract_id=${id}
                AND (year < ${newStart.getUTCFullYear()} OR
                  (year=${newStart.getUTCFullYear()} AND month<${newStart.getUTCMonth() + 1}))
                AND accrual_voucher_id IS NULL AND voucher_id IS NULL AND paid_amount::numeric=0
            `);
          }
          await tx.update(propertyContracts).set(contractUpdates).where(eq(propertyContracts.id, id));

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || "unknown",
              companyId,
              action: "update",
              tableName: "property_contracts",
              recordId: id,
              recordIdentifier: `Contract#${id} Unit#${contract.unitId}`,
              changes: {
                ...(tenantName !== contract.tenantName
                  ? { tenantName: { old: contract.tenantName ?? null, new: tenantName } }
                  : {}),
                ...(startDate !== contract.startDate
                  ? { startDate: { old: contract.startDate ?? null, new: startDate } }
                  : {}),
                ...(guaranteeAmount !== undefined
                  ? { guaranteeAmount: { old: contract.guaranteeAmount ?? null, new: guaranteeAmount } }
                  : {}),
              },
            },
            tx
          );
        });

        res.json({ ok: true });
      } catch (e: unknown) {
        if (e instanceof CompanyAccessError) return sendCompanyAccessError(res, e);
        res.status((e as { status?: number })?.status === 409 ? 409 : 500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
