import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import type { Express } from "express";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { logger } from "../../lib/logger";
import { containers, updateContainerTrackingSchema, userCompanyRoles, type InsertContainer } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { getEtaTrackingSummary } from "../../services/json-cargo-tracking/jsonCargoTrackingService";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { registerContainerEtaRoutes } from "./registerContainerEtaRoutes";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { getSessionUserId } from "../../lib/requestContext";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { runWithAddedCompanies } from "../../services/security/addedCompanyScope";

const updateTrackingInput = {
  params: idParams,
  query: emptyQuery,
  body: updateContainerTrackingSchema.strict(),
} satisfies RequestSchemas;

/**
 * Records the offload date. When an offload date is recorded, always force
 * status to OFFLOADED regardless of the container's previous location or status.
 */
function applyOffloadDate(updateData: Partial<InsertContainer>, offloadDate: string | null): void {
  updateData.offloadDate = offloadDate || null;
  if (offloadDate) updateData.status = "OFFLOADED";
}

/**
 * May this user edit a container of `ownerCompanyId` while `companyId` is open?
 * Yes with a role in the owner company (Admin/Owner cross-company OTW edits), or
 * when the open company is the destination of an active trade: one physical
 * record is shared, and the parent immediately sees the update on that record.
 */
async function mayEditOtherCompanyContainer(
  id: number,
  ownerCompanyId: number,
  { companyId, userId }: { companyId: number; userId: string }
): Promise<boolean> {
  const [roleRow] = await db
    .select({ id: userCompanyRoles.id })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, userId), eq(userCompanyRoles.companyId, ownerCompanyId)))
    .limit(1);
  if (roleRow) return true;
  const linkedDestination = await db.execute(sql`
    SELECT 1 FROM intercompany_trades trade
    WHERE trade.physical_container_id = ${id}
      AND trade.destination_company_id = ${companyId}
      AND trade.source_company_id = ${ownerCompanyId}
      AND trade.state = 'active'
    LIMIT 1
  `);
  return linkedDestination.rows.length > 0;
}

/** Saves the fields and returns the container, or nothing when the user may not edit it. */
async function saveTracking(
  id: number,
  updateData: Partial<InsertContainer>,
  viewer: { companyId: number; userId: string }
) {
  const [existing] = await db
    .select({ id: containers.id, companyId: containers.companyId })
    .from(containers)
    .where(eq(containers.id, id))
    .limit(1);
  if (!existing) return undefined;
  if (
    existing.companyId !== viewer.companyId &&
    !(await mayEditOtherCompanyContainer(id, existing.companyId, viewer))
  ) {
    return undefined;
  }
  await db.update(containers).set(updateData).where(eq(containers.id, id));
  const [updated] = await db.select().from(containers).where(eq(containers.id, id)).limit(1);
  return updated;
}

export function registerContainerTrackingRoutes(app: Express) {
  app.patch(
    "/api/containers/:id/tracking",
    requireAuth,
    requireNonPOS,
    validateRequest(updateTrackingInput),
    async (req, res) => {
      const _t = Date.now();
      const _uid = req.session.userId;
      const _cid = req.session.currentCompanyId;
      try {
        logger.info("container tracking update started", {
          module: "containers",
          action: "updateTracking",
          userId: _uid,
          companyId: _cid,
        });
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }
        if (isExistingRecordReadOnlyRole(req.session.currentRole ?? req.user?.role)) {
          return res.status(403).json({ message: "This role cannot edit existing containers" });
        }
        const { params, body } = validatedInput(req, updateTrackingInput);
        const id = params.id;

        const {
          shopName,
          eta,
          etaSource,
          transporter,
          transportFee,
          numberPlate,
          trackingLocation,
          borderDate,
          offloadDate,
          agent,
          dutyFee,
          docReceived,
          trackingDescription,
          docsSentDate,
          freightStatus,
          trackingLink,
          status,
          blDocs,
        } = body;
        const updateData: Partial<InsertContainer> = {};
        const applyShopName = () => {
          if (shopName !== undefined) updateData.shopName = shopName;
        };
        applyShopName();
        const applyEta = () => {
          if (eta !== undefined) updateData.eta = eta || null;
        };
        applyEta();
        if (etaSource !== undefined) updateData.etaSource = etaSource;
        if (transporter !== undefined) updateData.transporter = transporter;
        applyTransportFields(transportFee, updateData, numberPlate, trackingLocation, borderDate);
        applyOffloadFields(offloadDate, updateData, agent, dutyFee, docReceived);
        applyTrackingFields(trackingDescription, updateData, docsSentDate, freightStatus, trackingLink);
        // `containers.status` is NOT NULL, but the request schema allows an explicit
        // null; writing it produced a NOT NULL violation rather than a clear result,
        // so an explicit null leaves the column unchanged.
        if (status != null) updateData.status = status;
        const applyBlDocs = () => {
          if (blDocs !== undefined) updateData.blDocs = blDocs || null;
        };
        applyBlDocs();

        const updated = await runWithAddedCompanies(await getAccessibleCompanyIds(getSessionUserId(req)), () =>
          saveTracking(id, updateData, { companyId, userId: getSessionUserId(req) })
        );
        if (!updated) {
          return res.status(404).json({ message: "Container not found" });
        }

        logger.info("container tracking update succeeded", {
          module: "containers",
          action: "updateTracking",
          userId: _uid,
          companyId: _cid,
          containerId: id,
          durationMs: Date.now() - _t,
        });
        res.json(updated);
      } catch (error: unknown) {
        logger.error("container tracking update failed", {
          module: "containers",
          action: "updateTracking",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error,
        });
        sendHttpError(res, error);
      }
    }
  );

  // Update container number

  registerContainerEtaRoutes(app);

  // GET /api/containers/eta-tracking-summary — dashboard summary, no secrets/raw data.
  app.get("/api/containers/eta-tracking-summary", requireAuth, requireNonPOS, async (req, res) => {
    if (!req.session.currentCompanyId) {
      return sendNoCompanySelected(res);
    }
    try {
      const summary = await getEtaTrackingSummary(req.session.currentCompanyId);
      res.json(summary);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) ?? "Failed to load ETA tracking summary" });
    }
  });

  // Get POs for a container (for viewing details from dashboard)
}

function applyTrackingFields(
  trackingDescription: string | null | undefined,
  updateData: Partial<InsertContainer>,
  docsSentDate: string | null | undefined,
  freightStatus: "Yes" | "No" | "Pending" | null | undefined,
  trackingLink: string | null | undefined
) {
  if (trackingDescription !== undefined) updateData.trackingDescription = trackingDescription;
  if (docsSentDate !== undefined) updateData.docsSentDate = docsSentDate || null;
  if (freightStatus !== undefined) updateData.freightStatus = freightStatus || null;
  if (trackingLink !== undefined) updateData.trackingLink = trackingLink || null;
}

function applyTransportFields(
  transportFee: string | null | undefined,
  updateData: Partial<InsertContainer>,
  numberPlate: string | null | undefined,
  trackingLocation: string | null | undefined,
  borderDate: string | null | undefined
) {
  if (transportFee !== undefined) updateData.transportFee = transportFee || null;
  if (numberPlate !== undefined) updateData.numberPlate = numberPlate;
  if (trackingLocation !== undefined) updateData.trackingLocation = trackingLocation;
  if (borderDate !== undefined) updateData.borderDate = borderDate || null;
}

function applyOffloadFields(
  offloadDate: string | null | undefined,
  updateData: Partial<InsertContainer>,
  agent: string | null | undefined,
  dutyFee: string | null | undefined,
  docReceived: boolean | undefined
) {
  if (offloadDate !== undefined) applyOffloadDate(updateData, offloadDate);
  if (agent !== undefined) updateData.agent = agent;
  if (dutyFee !== undefined) updateData.dutyFee = dutyFee || null;
  if (docReceived !== undefined) updateData.docReceived = docReceived;
}
