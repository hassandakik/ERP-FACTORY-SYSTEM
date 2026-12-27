/**
 * factoryDispatchBatchRoutes: DispatchBaleSearch endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";

import { requireAuth } from "../../../auth";

import {} from "@shared/schema";

import { getCompanyId } from "./_helpers";

import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { findBaleAndScan } from "../../../services/factory/dispatch-batches/findBaleAndScan";

export function registerDispatchBaleSearchRoutes(app: Express) {
  // ── GET /api/factory/bale-search ──────────────────────────────────────────
  // Search bale by reference number — returns status + dispatch/invoice info
  app.get("/api/factory/bale-search", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const q = ((req.query.q as string) || "").trim();
      if (!q) return res.status(400).json({ message: "q parameter is required" });

      // 1. Find bale in factory_bales by reference_number
      const { bale, scan } = await findBaleAndScan({ companyId, q });

      if (!bale && !scan) {
        return res.status(404).json({ message: `Bale "${q}" not found` });
      }

      let status: string;
      if (scan?.batchStatus === "INVOICED") {
        status = "SOLD";
      } else if (scan) {
        status = "RESERVED_FOR_DISPATCH";
      } else {
        status = String(bale?.status || "IN_STOCK");
      }

      res.json({
        bale: bale
          ? {
              referenceNumber: bale.referenceNumber,
              articleCode: bale.articleCode,
              productName: bale.productName,
              weightKg: bale.weightKg,
              status: bale.status,
            }
          : null,
        status,
        dispatch: scan
          ? {
              scanId: scan.scanId,
              batchId: scan.batchId,
              batchNumber: scan.batchNumber,
              batchStatus: scan.batchStatus,
              truckRideId: scan.truckRideId,
              rideNumber: scan.rideNumber,
              truckPlate: scan.truckPlate,
              driverName: scan.driverName,
              rideStatus: scan.rideStatus,
              customerId: scan.customerId,
              customerName: scan.customerName,
              proformaName: scan.proformaName,
              articleCode: scan.articleCode,
              productName: scan.productName,
              weightKg: scan.weightKg,
              amount: scan.amount,
              currency: scan.currency,
              scannedAt: scan.scannedAt,
              invoiceNumber: scan.invoiceNumber,
              orderId: scan.orderId,
            }
          : null,
      });
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
}
