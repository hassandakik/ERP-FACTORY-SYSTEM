// Extracted from ./factoryStaffTrackingRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { attendanceApprovalRateLimiter } from "../attendanceEditPolicy";
import { validateStaffTrackingBulkRequest } from "./validateStaffTrackingBulkRequest";
import { applyFinalizeProduction, saveStaffTrackingBulk } from "./staffTrackingBulkSave";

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
    notesOnly: z.boolean().optional(),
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
          groupName: z.unknown().optional(), // sent by client/src/pages/factory/bale-stock-entry/useFactoryProductionTargetsState.ts; not used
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
        const { records, finalize } = staffTrackingBulkRequest;

        const finalizeState = await applyFinalizeProduction(staffTrackingBulkRequest);
        await saveStaffTrackingBulk(staffTrackingBulkRequest, req, finalizeState);

        res.json({ success: true, saved: records.length, finalized: finalize });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
