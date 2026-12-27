// Extracted from ./factoryInsuranceRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";

import { logger } from "../../../lib/logger";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../../db";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { clearAllInput, importApplyInput } from "../shared/factoryInsuranceRouteSchemas";
import { auditLog, insuranceMemberMonthlyAmounts, insuranceMembers } from "@shared/schema";
import { resolveRequestCompanyId } from "../../../services/security/requestCompanyScope";
import {
  privilegedDestructiveRateLimit,
  privilegedMutationRateLimit,
} from "../../../middleware/privilegedEndpointSecurity";
import type { InsuranceImportRow } from "../../../services/factory/insuranceWorkbookImport";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { sendRouteError } from "./factoryInsuranceRoutesHelpers";
import {
  CLEAR_CONFIRMATION,
  findOrCreateLedgerTx,
  insuranceImportApplySchema,
  normalizedMemberName,
} from "../../../services/factory/insurance/factoryInsuranceHelpers";
import { indexMembersByName } from "../../../services/factory/insurance/insuranceMemberNames";
import { clearInsuranceData } from "../../../services/factory/insurance/clearInsuranceData";

export function registerInsuranceImportApplyRoutes(app: Express) {
  app.post(
    "/api/insurance/import/apply",
    privilegedMutationRateLimit,
    requireAuth,
    validateRequest(importApplyInput),
    async (req: Request, res: Response) => {
      try {
        const parsed = insuranceImportApplySchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid import data", errors: parsed.error.issues });
        }
        const companyId = resolveRequestCompanyId(req);
        const rows = parsed.data.rows as InsuranceImportRow[];
        const duplicateKeys = new Set<string>();
        for (const row of rows) {
          const key = `${row.monthStart}:${normalizedMemberName(row.name)}`;
          if (duplicateKeys.has(key)) {
            return res.status(400).json({ message: `Duplicate member ${row.name} for ${row.monthStart}` });
          }
          duplicateKeys.add(key);
        }
        const result = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"insurance-import:" + companyId}))`);
          const existingRows = await tx
            .select()
            .from(insuranceMembers)
            .where(eq(insuranceMembers.companyId, companyId));
          const existingByName = indexMembersByName(existingRows);
          const rowsByMember = new Map<string, InsuranceImportRow[]>();
          for (const row of rows) {
            const key = normalizedMemberName(row.name);
            const resolveRowsMemberKey = () => rowsByMember.set(key, [...(rowsByMember.get(key) ?? []), row]);
            resolveRowsMemberKey();
          }
          let createdMembers = 0;
          let updatedMembers = 0;
          let monthlyAmountsUpserted = 0;
          for (const [memberKey, memberRows] of rowsByMember) {
            memberRows.sort((a, b) => a.monthStart.localeCompare(b.monthStart));
            let member = existingByName.get(memberKey)?.[0];
            if (!member) {
              const firstRow = memberRows[0];
              const earliestStartDate = memberRows.reduce(
                (earliest, row) => (row.startDate < earliest ? row.startDate : earliest),
                firstRow.startDate
              );
              const ledger = await findOrCreateLedgerTx(tx, companyId, `Insurance - ${firstRow.name}`, "Liability");
              const buildValuesInput = () => ({
                companyId,
                name: firstRow.name,
                nationality: firstRow.nationality ?? null,
                positionWorking: firstRow.positionWorking ?? null,
                insuranceNumber: firstRow.insuranceNumber ?? null,
                startDate: earliestStartDate,
                amount: memberRows[memberRows.length - 1].amount,
                dob: firstRow.dob ?? null,
                notes: firstRow.notes ?? null,
                active: true,
                ledgerAccountId: ledger.id,
              });
              const [inserted] = await tx.insert(insuranceMembers).values(buildValuesInput()).returning();
              if (!inserted) throw new Error(`Failed to create Insurance member ${firstRow.name}`);
              member = inserted;
              existingByName.set(memberKey, [member]);
              createdMembers += 1;
            } else {
              updatedMembers += 1;
            }

            for (const row of memberRows) {
              await tx
                .insert(insuranceMemberMonthlyAmounts)
                .values({
                  companyId,
                  memberId: member.id,
                  monthStart: row.monthStart,
                  amount: row.amount,
                })
                .onConflictDoUpdate({
                  target: [
                    insuranceMemberMonthlyAmounts.companyId,
                    insuranceMemberMonthlyAmounts.memberId,
                    insuranceMemberMonthlyAmounts.monthStart,
                  ],
                  set: { amount: row.amount, updatedAt: new Date() },
                });
              monthlyAmountsUpserted += 1;
            }

            const [latestAmount] = await tx
              .select({ amount: insuranceMemberMonthlyAmounts.amount })
              .from(insuranceMemberMonthlyAmounts)
              .where(
                and(
                  eq(insuranceMemberMonthlyAmounts.companyId, companyId),
                  eq(insuranceMemberMonthlyAmounts.memberId, member.id)
                )
              )
              .orderBy(desc(insuranceMemberMonthlyAmounts.monthStart))
              .limit(1);
            if (latestAmount) {
              await tx
                .update(insuranceMembers)
                .set({ amount: latestAmount.amount })
                .where(and(eq(insuranceMembers.companyId, companyId), eq(insuranceMembers.id, member.id)));
            }
          }
          const resolveInsertAuditLogValues = () =>
            tx.insert(auditLog).values({
              userId: String(req.session.userId ?? "system"),
              username: req.session.username ?? "unknown",
              companyId,
              action: "import",
              tableName: "insurance_members",
              recordIdentifier: "multi-sheet-excel-import",
              changes: {
                createdMembers: { old: null, new: createdMembers },
                updatedMembers: { old: null, new: updatedMembers },
                monthlyAmountsUpserted: { old: null, new: monthlyAmountsUpserted },
              },
            });
          await resolveInsertAuditLogValues();
          return { createdMembers, updatedMembers, monthlyAmountsUpserted };
        });
        return res.json(result);
      } catch (error: unknown) {
        logger.error("POST /api/insurance/import/apply error:", { error });
        sendRouteError(res, error, "Failed to import Insurance workbook");
      }
    }
  );

  app.post(
    "/api/insurance/admin/clear-all",
    privilegedDestructiveRateLimit,
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(clearAllInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveRequestCompanyId(req);
        if (req.body?.confirmation !== CLEAR_CONFIRMATION) {
          return res.status(400).json({
            message: `Type ${CLEAR_CONFIRMATION} to confirm`,
            confirmationRequired: CLEAR_CONFIRMATION,
          });
        }

        const result = await clearInsuranceData({
          companyId,
          retirementActor: sessionRetirementActor(req),
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
        });

        logger.warn("Insurance records cleared", {
          companyId,
          userId: req.session.userId ?? null,
          ...result,
        });
        return res.json(result);
      } catch (error: unknown) {
        logger.error("POST /api/insurance/admin/clear-all error:", { error });
        sendRouteError(res, error, "Failed to clear Insurance records");
      }
    }
  );
}
