import type { Express } from "express";
import { normalizeGroundScanReference } from "@shared/groundScanReference";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import {
  createGroundScanInput,
  bulkGroundScanInput,
  deleteGroundScanInput,
  clearGroundScanInput,
  resolveScanLocation,
} from "./factoryGroundScanRoutesHelpers";
import {
  findGroundScanByReference,
  insertBulkGroundScanItem,
  insertGroundScanItem,
  listLatestGroundScanItems,
  type BulkGroundScanScope,
} from "./factoryGroundScanQueries";

export function registerFactoryGroundScanRoutes(app: Express) {
  app.get(
    "/api/factory/ground-scan-items",
    requireAuth,
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const location = await resolveScanLocation(companyId, req.query.locationId);
        if ("status" in location) return res.status(location.status).json({ message: location.message });
        const { locVal } = location;
        const result = await listLatestGroundScanItems(companyId, locVal);
        return res.json(result.rows);
      } catch (e: unknown) {
        return res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.post(
    "/api/factory/ground-scan-items",
    requireAuth,
    validateRequest(createGroundScanInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const userId = req.session.userId;
        const { locationId, referenceNumber } = req.body;
        const ref = normalizeGroundScanReference(String(referenceNumber ?? ""));
        if (!ref) return res.status(400).json({ message: "referenceNumber required" });
        // Physical verification accepts priority non-bale references; Daily Scan applies production exclusions separately.
        const location = await resolveScanLocation(companyId, locationId);
        if ("status" in location) return res.status(location.status).json({ message: location.message });
        const { locVal } = location;

        const check = await findGroundScanByReference(companyId, locVal, ref);
        if (check.rowCount && check.rowCount > 0) {
          return res.status(409).json({ message: "This bale has already been scanned." });
        }

        const result = await insertGroundScanItem(companyId, locVal, ref, req.body, userId);
        // Another scanner may have inserted the same reference after our initial check.
        if (!result.rowCount) {
          return res.status(409).json({ message: "This bale has already been scanned." });
        }
        return res.status(201).json(result.rows[0]);
      } catch (e: unknown) {
        return res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.post(
    "/api/factory/ground-scan-items/bulk",
    requireAuth,
    validateRequest(bulkGroundScanInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const userId = req.session.userId;
        const { locationId, items } = req.body;
        if (!Array.isArray(items) || items.length === 0) return res.json({ inserted: 0, skipped: 0 });
        const location = await resolveScanLocation(companyId, locationId);
        if ("status" in location) return res.status(location.status).json({ message: location.message });
        const { locVal } = location;

        let inserted = 0;
        let skipped = 0;
        // Each independent list has its own normalized unique reference index.
        // This also covers concurrent scans in the unassigned All locations list.
        const scope: BulkGroundScanScope = { companyId, locVal, userId };
        for (const item of items) {
          if (await insertBulkGroundScanItem(scope, item)) inserted++;
          else skipped++;
        }
        return res.json({ inserted, skipped });
      } catch (e: unknown) {
        return res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.delete(
    "/api/factory/ground-scan-items/:id",
    requireAuth,
    validateRequest(deleteGroundScanInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const id = parseInt(req.params.id, 10);
        if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
        await pool.query(`DELETE FROM factory_ground_scan_items WHERE id=$1 AND company_id=$2`, [id, companyId]);
        return res.json({ success: true });
      } catch (e: unknown) {
        return res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  app.delete(
    "/api/factory/ground-scan-items",
    requireAuth,
    validateRequest(clearGroundScanInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const location = await resolveScanLocation(companyId, req.query.locationId);
        if ("status" in location) return res.status(location.status).json({ message: location.message });
        const { locVal } = location;
        if (locVal !== null) {
          await pool.query(`DELETE FROM factory_ground_scan_items WHERE company_id=$1 AND location_id=$2`, [
            companyId,
            locVal,
          ]);
        } else {
          // All locations is its own scan list, not a union of named locations.
          await pool.query(`DELETE FROM factory_ground_scan_items WHERE company_id=$1 AND location_id IS NULL`, [
            companyId,
          ]);
        }
        return res.json({ success: true });
      } catch (e: unknown) {
        return res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
