/**
 * rentalUnitsContractsRoutes: RentalContract endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { RentalRoutesContext } from "./_helpers";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { HADI_UNLINK_CONTRACT_IDS } from "../../../services/rental/hadiRentalUnlinkPolicy";
import { logger } from "../../../lib/logger";
import { getCompanyId, ensureMonthlyLedgerRows, type RentalModule } from "../shared";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { companies, propertyUnits, propertyContracts, insertPropertyContractSchema } from "@shared/schema";
import { logAudit } from "../../helpers/_helpers";
import { requireCreateOnlyVerifiedCreate } from "../../../services/security/createOnlyVerifiedCreates";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { createContractInput, editContractInfoInput, modifyRentInput } from "../rentalWriteRouteSchemas";
import {
  assertCompanyAccess,
  CompanyAccessError,
  sendCompanyAccessError,
} from "../../../security/companyAccessBoundary";
import { getSessionUserId } from "../../../lib/requestContext";

/**
 * A linked company may later settle the contract's rent, so a contract may
 * only be linked to a company the caller can access: the same companies the
 * contract form offers (GET /api/companies). Linking to none, or to the
 * contract's own company, needs no further check.
 */
async function assertLinkableCompany(req: Request, companyId: number, linkedCompanyId: number | null | undefined) {
  if (linkedCompanyId === null || linkedCompanyId === undefined || linkedCompanyId === companyId) return;
  await assertCompanyAccess(String(req.session.userId ?? ""), linkedCompanyId);
}

/**
 * The rental terms a new contract keeps for its whole life: the form's choice,
 * else the company's billing default, else anniversary billing.
 */
async function stableContractTerms(
  companyId: number,
  data: Pick<z.infer<typeof insertPropertyContractSchema>, "billingPolicy" | "openingProration" | "openingAmount">
) {
  const [company] = await db
    .select({ rentalBillingDefault: companies.rentalBillingDefault })
    .from(companies)
    .where(eq(companies.id, companyId));
  return {
    billingPolicy: data.billingPolicy ?? company?.rentalBillingDefault ?? "ANNIVERSARY",
    openingProration: data.openingProration ?? "ACTUAL_DAYS",
    openingAmount: data.openingAmount ?? null,
  } as const;
}

const HADI_UNLINK_KEEP_HISTORY_MESSAGE =
  "Use Unlink & Keep History from HADI L'SHI Rentals to preserve the independent statements.";

/**
 * A reviewed HADI L'SHI Properties contract may not be linked to or unlinked
 * from company 1 by editing the link: Unlink & Keep History preserves the
 * independent statements.
 */
function isHadiReviewedLinkChange(
  companyId: number,
  module: RentalModule,
  id: number,
  linkedCompanyId: number | null | undefined,
  currentLinkedCompanyId: number | null
): boolean {
  return (
    companyId === 13 &&
    module === "PROPERTIES" &&
    HADI_UNLINK_CONTRACT_IDS.some((reviewed) => reviewed === id) &&
    linkedCompanyId !== undefined &&
    linkedCompanyId !== currentLinkedCompanyId &&
    (linkedCompanyId === 1 || currentLinkedCompanyId === 1)
  );
}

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
          await tx.update(propertyContracts).set(contractUpdates).where(eq(propertyContracts.id, id));

          // Clean up ledger rows that are now before the new start date
          const newStart = new Date(startDate);
          const newStartYear = newStart.getUTCFullYear();
          const newStartMonth = newStart.getUTCMonth() + 1;

          // Delete rows before the new start date that have no payments (zero or null paidAmount)
          await tx.execute(sql`
          DELETE FROM property_monthly_ledger
          WHERE contract_id = ${id}
            AND (year < ${newStartYear} OR (year = ${newStartYear} AND month < ${newStartMonth}))
            AND (paid_amount IS NULL OR paid_amount::numeric = 0)
        `);

          // Zero out expected amount for rows before the new start date that DO have payments
          // (they become pure credit entries rather than appearing as unpaid obligations)
          await tx.execute(sql`
          UPDATE property_monthly_ledger
          SET expected_amount = 0
          WHERE contract_id = ${id}
            AND (year < ${newStartYear} OR (year = ${newStartYear} AND month < ${newStartMonth}))
            AND paid_amount::numeric > 0
        `);

          // Restore expected_amount for any paid months AT or AFTER the new start date
          // that were accidentally zeroed by a previous start-date change.
          // We set expected_amount = paid_amount so the month shows outstanding = $0
          // (the tenant paid what they owed; the zeroed expected was a data inconsistency).
          await tx.execute(sql`
          UPDATE property_monthly_ledger
          SET expected_amount = paid_amount
          WHERE contract_id = ${id}
            AND (year > ${newStartYear} OR (year = ${newStartYear} AND month >= ${newStartMonth}))
            AND expected_amount::numeric = 0
            AND paid_amount::numeric > 0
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
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
