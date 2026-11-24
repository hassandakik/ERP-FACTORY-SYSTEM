// Extracted from ./factoryStaffTrackingRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import {
  type CategoryCaptureCarry,
  freezeProductionBonusCategoryEvidence,
} from "../../services/factory/productionBonusCategoryCapture";
import { getErrorMessage } from "../../lib/httpHandlers";
import { resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { attendanceApprovalRateLimiter } from "./attendanceEditPolicy";
import { logAudit } from "../helpers/auditWriteAdapter";
import { loadPreviousDailyCarry, loadProducedByWorker } from "./factoryStaffTrackingQueries";
import { validateStaffTrackingBulkRequest } from "./validateStaffTrackingBulkRequest";

// The handler keeps its own period, count and per-record checks and messages;
// this fixes the shape the Production Targets screens send.
const trackingNumber = z.union([z.number(), z.string()]);
const bulkTrackingInput = {
  query: emptyQuery,
  body: z.strictObject({
    page: z.string().optional(),
    periodType: z.string().optional(),
    periodStart: z.string().optional(),
    periodEnd: z.string().optional(),
    finalize: z.boolean().optional(),
    adminUsername: z.string().nullable().optional(),
    adminPassword: z.string().nullable().optional(),
    records: z
      .array(
        z.strictObject({
          personType: z.string().optional(),
          personId: trackingNumber,
          status: z.string().nullable().optional(),
          category: z.string().nullable().optional(),
          categoryOverridden: z.boolean().optional(),
          targetBales: trackingNumber.nullable().optional(),
          targetBalesOverridden: z.boolean().optional(),
          producedBales: trackingNumber.nullable().optional(),
          notes: z.string().nullable().optional(),
          groupName: z.unknown().optional(), // sent by client/src/pages/factory/useFactoryProductionTargetsState.ts; not used
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export function registerStaffTrackingBulkRoute(app: Express) {
  app.post(
    "/api/factory/staff-tracking/bulk",
    requireAuth,
    attendanceApprovalRateLimiter,
    validateRequest(bulkTrackingInput),
    async (req: Request, res: Response) => {
      try {
        const staffTrackingBulkRequest = await validateStaffTrackingBulkRequest(req, res);
        if (staffTrackingBulkRequest.done) return staffTrackingBulkRequest.value;
        const {
          companyId,
          page,
          periodType,
          periodStart,
          periodEnd,
          finalize,
          records,
          attendanceApprover,
          activeProductionLinks,
          normalizedRecords,
        } = staffTrackingBulkRequest;

        let finalizeCarryFrom: CategoryCaptureCarry | null = null;
        let finalizedSourceCount: number | null = null;
        if (finalize) {
          const finalizeWorkerIds = normalizedRecords
            .filter((row) => row.personType === "worker")
            .map((row) => row.personId);
          const carryFrom = await loadPreviousDailyCarry(companyId, periodStart);
          finalizeCarryFrom = carryFrom;
          const producedByWorker = await loadProducedByWorker(
            companyId,
            periodStart,
            periodEnd,
            finalizeWorkerIds,
            carryFrom
          );
          finalizedSourceCount = [...producedByWorker.values()].reduce((total, count) => total + count, 0);
          for (const row of normalizedRecords) {
            if (row.personType === "worker") row.producedBales = producedByWorker.get(row.personId) ?? 0;
          }

          // Every linked worker displays the shared team output. The production
          // summary de-duplicates the link so the factory total is still counted once.
          for (const link of activeProductionLinks) {
            const teamProduced = link.members.reduce(
              (sum, member) => sum + (producedByWorker.get(member.workerId) ?? 0),
              0
            );
            const memberIds = new Set(link.members.map((member) => member.workerId));
            for (const row of normalizedRecords) {
              if (row.personType === "worker" && memberIds.has(row.personId)) {
                row.producedBales = teamProduced;
              }
            }
          }
        }

        const values = normalizedRecords.map(
          ({
            personType,
            personId,
            groupName,
            category,
            categoryOverridden,
            targetBales,
            targetBalesOverridden,
            producedBales,
            status,
            notes,
          }) => sql`(
          ${companyId}, ${page}, ${periodType}, ${periodStart}, ${periodEnd},
          ${personType}, ${personId}, ${groupName}, ${category}, ${categoryOverridden},
          ${targetBales}, ${targetBalesOverridden}, ${producedBales}, ${status}, ${notes},
          ${req.session.userId || null}, now()
        )`
        );

        await db.transaction(async (tx) => {
          if (attendanceApprover) {
            await logAudit(
              {
                userId: String(req.session.userId || req.user?.id || ""),
                username: String((req.user as { username?: string } | undefined)?.username || req.session.userId || ""),
                companyId,
                action: "update",
                tableName: "factory_staff_tracking_entries",
                recordIdentifier: `attendance:${periodType}:${periodStart}:${periodEnd}`,
                changes: {
                  approvedBy: { new: attendanceApprover.username },
                  approvedByUserId: { new: attendanceApprover.id },
                  authorizationMethod: { new: attendanceApprover.authorizationMethod },
                  periodStart: { new: periodStart },
                  periodEnd: { new: periodEnd },
                  personIds: { new: normalizedRecords.map(({ personType, personId }) => `${personType}:${personId}`) },
                },
              },
              tx
            );
          }
          if (finalize) {
            // Serialize closing the production day with bonus approval/payment
            // (84023). An in-flight live bonus decision cannot race the immutable
            // finalized source at the same company.
            await tx.execute(sql`SELECT pg_advisory_xact_lock(84023, ${companyId})`);
            // Recheck inside the serialized close transaction, not just before
            // calculating the daily matrix; conflicting closes must roll back.
            await tx.execute(sql`SELECT pg_advisory_xact_lock(7643, ${companyId})`);
            const locked = resultRows(
              await tx.execute(sql`
            SELECT 1 FROM factory_staff_tracking_period_closures
            WHERE company_id = ${companyId} AND page_type = 'production'
              AND period_type = 'daily' AND period_start = ${periodStart}::date
              AND period_end = ${periodEnd}::date LIMIT 1
          `)
            );
            if (locked.length) throw new Error("Production already finalized; category evidence is immutable");
          }
          if (page === "production") {
            const currentWorkerIds = normalizedRecords.map((row) => row.personId);
            await tx.execute(sql`
            DELETE FROM factory_staff_tracking_entries
            WHERE company_id = ${companyId}
              AND page_type = ${page}
              AND period_type = ${periodType}
              AND period_start = ${periodStart}
              AND period_end = ${periodEnd}
              AND person_type = 'worker'
              AND NOT (person_id = ANY(${sqlArray(currentWorkerIds)}))
          `);
          }

          await tx.execute(sql`
          INSERT INTO factory_staff_tracking_entries (
            company_id, page_type, period_type, period_start, period_end,
            person_type, person_id, group_name, category, category_overridden,
            target_bales, target_overridden, produced_bales, status, notes, created_by, updated_at
          ) VALUES ${sql.join(values, sql`, `)}
          ON CONFLICT (company_id, page_type, period_type, period_start, period_end, person_type, person_id)
          DO UPDATE SET
            group_name = EXCLUDED.group_name,
            category = EXCLUDED.category,
            category_overridden = EXCLUDED.category_overridden,
            target_bales = EXCLUDED.target_bales,
            target_overridden = EXCLUDED.target_overridden,
            produced_bales = EXCLUDED.produced_bales,
            status = EXCLUDED.status,
            notes = EXCLUDED.notes,
            updated_at = now()
        `);

          if (finalize) {
            const frozenBales = await freezeProductionBonusCategoryEvidence(
              tx,
              companyId,
              periodStart,
              normalizedRecords.filter((row) => row.personType === "worker").map((row) => row.personId),
              String(req.session.userId || ""),
              finalizeCarryFrom
            );
            if (frozenBales !== finalizedSourceCount)
              throw new Error("Production changed while finalizing; bale category evidence and totals disagree");
            await tx.execute(sql`
            INSERT INTO factory_staff_tracking_period_closures (
              company_id, page_type, period_type, period_start, period_end, ended_by, ended_at
            ) VALUES (
              ${companyId}, ${page}, ${periodType}, ${periodStart}, ${periodEnd}, ${req.session.userId || null}, now()
            )
            ON CONFLICT (company_id, page_type, period_type, period_start, period_end) DO NOTHING
          `);
          }
        });

        res.json({ success: true, saved: records.length, finalized: finalize });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
