import { errorFacts } from "@shared/errorFacts";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { type Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { companies, userLocations } from "@shared/schema";
import { getRetailCashDrawerBalance } from "../../services/retail/retailFinancialQueries";
import { eq, and } from "drizzle-orm";
import { parseMoneyInput } from "../../lib/money";
import { z } from "zod";
import { emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const numberOrString = z.union([z.number(), z.string()]);

// client/src/pages/pos/RetailShiftPanel.tsx sends { locationId, cashAccountId };
// the handler also stores openingCash and posStation when a caller sends them.
const openShiftInput = {
  query: emptyQuery,
  body: z.strictObject({
    locationId: numberOrString.nullable().optional(),
    cashAccountId: numberOrString.nullable().optional(),
    openingCash: numberOrString.nullable().optional(),
    posStation: numberOrString.nullable().optional(),
  }),
} satisfies RequestSchemas;

// The handler parses the id with parseInt and keeps its own closingCash checks.
const closeShiftInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({
    closingCash: numberOrString.nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

function registerShiftCloseRoute(app: Express) {
  // Close a shift
  app.post("/api/pos/shifts/:id/close", requireAuth, validateRequest(closeShiftInput), async (req, res) => {
    try {
      const shiftId = parseInt(req.params.id);
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({ message: "User not authenticated" });
      }

      const shift = await storage.getShiftById(shiftId);
      if (!shift) {
        return res.status(404).json({ message: "Shift not found" });
      }

      // Verify user owns this shift and it belongs to current company
      if (shift.userId !== userId) {
        return res.status(403).json({ message: "You can only close your own shifts" });
      }
      if (shift.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({ message: "Access denied" });
      }

      if (shift.status === "closed") {
        return res.status(400).json({ message: "Shift is already closed" });
      }

      const { closingCash, notes } = req.body;

      if (closingCash === undefined || closingCash === null) {
        return res.status(400).json({ message: "Closing cash amount is required" });
      }
      if (!parseMoneyInput(closingCash)) return res.status(400).json({ message: "Invalid amount" });

      const closedShift = await storage.closeShift(shiftId, closingCash.toString(), notes, {
        userId,
        username: req.user?.username ?? null,
      });
      res.json(closedShift);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}

export function registerPosShiftRoutes(app: Express): void {
  // POS Shift Management Routes
  // Get current open shift for user at location
  app.get("/api/pos/shifts/current", requireAuth, async (req, res) => {
    try {
      const locationId = parseInt(req.query.locationId as string);
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      if (!locationId || isNaN(locationId)) {
        return res.status(400).json({ message: "Location ID is required" });
      }

      // Verify location belongs to current company
      const location = await storage.getLocationById(locationId);
      if (!location || location.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({ message: "Access denied" });
      }

      const shift = await storage.getCurrentShift(userId, locationId);
      res.json(shift || null);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // Get shift history for a location
  app.get("/api/pos/shifts/history", requireAuth, async (req, res) => {
    try {
      const locationId = parseInt(req.query.locationId as string);
      const limit = parseInt(req.query.limit as string) || 50;

      if (!locationId || isNaN(locationId)) {
        return res.status(400).json({ message: "Location ID is required" });
      }

      // Verify location belongs to current company
      const location = await storage.getLocationById(locationId);
      if (!location || location.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({ message: "Access denied" });
      }

      let shifts = await storage.getShiftsByLocation(locationId, limit);
      // POS users can only see their own shifts
      if (req.user && hasRolePermission(req.user.role, "pos.terminal")) {
        const posUserId = req.user.id;
        shifts = shifts.filter((s) => s.userId === posUserId);
      }
      res.json(shifts);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // Get shift by ID with report data
  app.get("/api/pos/shifts/:id", requireAuth, async (req, res) => {
    try {
      const shiftId = parseInt(req.params.id);
      const shift = await storage.getShiftById(shiftId);

      if (!shift) {
        return res.status(404).json({ message: "Shift not found" });
      }

      // Verify shift belongs to current company
      if (shift.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({ message: "Access denied" });
      }

      // POS users can only access their own shifts
      if (req.user && hasRolePermission(req.user.role, "pos.terminal") && shift.userId !== req.user.id) {
        return res.status(403).json({ message: "Access denied" });
      }

      res.json(shift);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // Open a new shift
  app.post("/api/pos/shifts/open", requireAuth, validateRequest(openShiftInput), async (req, res) => {
    try {
      const userId = req.user?.id;
      const username = req.user?.username;

      if (!userId || !username) {
        return res.status(401).json({ message: "User not authenticated" });
      }
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const { locationId, cashAccountId, openingCash, posStation } = req.body;

      if (!locationId) {
        return res.status(400).json({ message: "Location is required" });
      }

      // Verify location belongs to current company
      const location = await storage.getLocationById(locationId);
      if (!location || location.companyId !== companyId) {
        return res.status(403).json({ message: "Access denied: Invalid location" });
      }

      // POS users may only open shifts at their assigned location(s)
      if (req.user && hasRolePermission(req.user.role, "pos.terminal")) {
        const assignedLocs = await db
          .select({ locationId: userLocations.locationId })
          .from(userLocations)
          .where(and(eq(userLocations.userId, req.user.id), eq(userLocations.companyId, companyId)));
        const allowedIds = assignedLocs.map((l) => l.locationId);
        if (!allowedIds.includes(locationId)) {
          return res.status(403).json({ message: "You can only open shifts at your assigned location" });
        }
      }

      // Check if user already has an open shift at this location
      const existingShift = await storage.getCurrentShift(userId, locationId);
      if (existingShift) {
        return res.status(400).json({
          message: "You already have an open shift at this location. Please close it first.",
          existingShiftId: existingShift.id,
          facts: errorFacts({ date: existingShift.openedAt?.toISOString().slice(0, 16).replace("T", " ") }),
        });
      }

      const [company] = await db
        .select({ companyType: companies.companyType })
        .from(companies)
        .where(eq(companies.id, companyId))
        .limit(1);
      // Retail cash belongs to the ledger. Do not trust an openingCash amount
      // from the browser or post a second opening accounting entry.
      const requestedAccountId = cashAccountId == null ? null : Number(cashAccountId);
      const drawer =
        company?.companyType === "retail"
          ? await getRetailCashDrawerBalance(companyId, locationId, requestedAccountId)
          : null;
      const openPosShift = () =>
        storage.openShift({
          companyId: companyId,
          locationId,
          userId,
          username,
          cashAccountId: drawer?.cashAccountId ?? cashAccountId ?? null,
          posStation: posStation || null,
          openingCash: drawer?.balance ?? openingCash ?? "0",
          status: "open",
        });
      const shift = await openPosShift();

      res.json(shift);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  registerShiftCloseRoute(app);
}
