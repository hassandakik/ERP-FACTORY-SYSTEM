// Extracted from ./invoicing.ts
import type { Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { parseId } from "../../../lib/parseId";
import { sql, eq, and } from "drizzle-orm";
import {
  customerDispatchBatches,
  customerDispatchTruckRides,
  customerProformas,
  customerProformaLines,
  customers,
} from "@shared/schema";

import { getCompanyId } from "./_helpers";
import { firstRow, resultRows } from "../../../lib/queryResult";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// ── GET /api/factory/dispatch-batches/:id/invoice-preview ─────────────────
// Preview the final invoice before generation — proforma-aware
export async function handleGetDispatchBatchInvoicePreview(req: Request, res: Response) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return sendNoCompanySelected(res);
    const batchId = parseId(req.params.id);
    if (batchId === null) return res.status(400).json({ message: "Invalid id" });

    const [batch] = await db
      .select()
      .from(customerDispatchBatches)
      .where(and(eq(customerDispatchBatches.id, batchId), eq(customerDispatchBatches.companyId, companyId)));
    if (!batch) return res.status(404).json({ message: "Batch not found" });
    if (batch.status === "INVOICED") return res.status(400).json({ message: "Batch already invoiced" });
    if (batch.status === "CANCELLED") return res.status(400).json({ message: "Batch is cancelled" });

    const [customer] = await db.select().from(customers).where(eq(customers.id, batch.customerId));

    // Proforma info
    let proforma = null;
    let proformaLines: (typeof customerProformaLines.$inferSelect)[] = [];
    if (batch.proformaId) {
      const rows = await db.select().from(customerProformas).where(eq(customerProformas.id, batch.proformaId));
      proforma = rows[0] || null;
      proformaLines = await db
        .select()
        .from(customerProformaLines)
        .where(eq(customerProformaLines.proformaId, batch.proformaId));
    }

    // Check for blocking conditions
    const allRides = await db
      .select()
      .from(customerDispatchTruckRides)
      .where(and(eq(customerDispatchTruckRides.batchId, batchId), eq(customerDispatchTruckRides.companyId, companyId)));

    const loadingRides = allRides.filter((r) => r.status === "LOADING" || r.status === "DRAFT");
    const dispatchedRides = allRides.filter((r) => r.status === "DISPATCHED");

    // Scanned bales grouped by article (active scans only)
    const articleSummary = await db.execute(sql`
        SELECT
          sc.article_code AS "articleCode",
          sc.product_name AS "productName",
          COUNT(*) AS "qty",
          COALESCE(SUM(sc.weight_kg), 0) AS "totalWeightKg",
          sc.price_used AS "pricePerBale",
          COALESCE(SUM(sc.amount), 0) AS "totalAmount"
        FROM customer_dispatch_bale_scans sc
        WHERE sc.batch_id = ${batchId} AND sc.company_id = ${companyId} AND sc.removed_at IS NULL
        GROUP BY sc.article_code, sc.product_name, sc.price_used
        ORDER BY sc.article_code
      `);
    const articleRows = resultRows<{
      articleCode: string;
      qty: string | null;
      totalAmount: string | null;
    }>(articleSummary);

    // Total scans
    const totalRows = await db.execute(sql`
        SELECT
          COUNT(*) AS "totalBales",
          COALESCE(SUM(weight_kg), 0) AS "totalWeightKg",
          COALESCE(SUM(amount), 0) AS "grandTotal"
        FROM customer_dispatch_bale_scans
        WHERE batch_id = ${batchId} AND company_id = ${companyId} AND removed_at IS NULL
      `);
    const totals = firstRow<{ totalBales: string | null }>(totalRows);

    // Mismatch warnings (bales with article codes not in the proforma)
    const mismatchRows = await db.execute(sql`
        SELECT DISTINCT sc.article_code AS "articleCode"
        FROM customer_dispatch_bale_scans sc
        WHERE sc.batch_id = ${batchId} AND sc.company_id = ${companyId} AND sc.removed_at IS NULL
          AND sc.article_code IS NOT NULL
          ${
            batch.proformaId
              ? sql`AND sc.article_code NOT IN (
                SELECT article_code FROM customer_proforma_lines WHERE proforma_id = ${batch.proformaId}
              )`
              : sql`AND 1=0`
          }
      `);
    const mismatches = resultRows(mismatchRows).map((r) => r.articleCode);

    // Proforma progress per article
    const proformaProgress = proformaLines.map((pl) => {
      const scanned = articleRows.find((a) => a.articleCode === pl.articleCode);
      return {
        articleCode: pl.articleCode,
        productName: pl.productName,
        proformaQty: pl.quantity,
        proformaPrice: pl.pricePerBale,
        scannedQty: parseInt(scanned?.qty || "0"),
        remaining: pl.quantity - parseInt(scanned?.qty || "0"),
        totalAmount: scanned?.totalAmount || "0",
      };
    });

    // Ride summary
    const rideSummary = await db.execute(sql`
        SELECT
          tr.id,
          tr.ride_number AS "rideNumber",
          tr.truck_plate AS "truckPlate",
          tr.driver_name AS "driverName",
          tr.status,
          COUNT(sc.id) FILTER (WHERE sc.removed_at IS NULL) AS "baleCount",
          COALESCE(SUM(sc.weight_kg) FILTER (WHERE sc.removed_at IS NULL), 0) AS "totalWeightKg",
          COALESCE(SUM(sc.amount) FILTER (WHERE sc.removed_at IS NULL), 0) AS "totalAmount"
        FROM customer_dispatch_truck_rides tr
        LEFT JOIN customer_dispatch_bale_scans sc ON sc.truck_ride_id = tr.id
        WHERE tr.batch_id = ${batchId} AND tr.company_id = ${companyId}
        GROUP BY tr.id
        ORDER BY tr.ride_number
      `);

    res.json({
      batch,
      customer: { id: customer?.id, legalName: customer?.legalName },
      proforma,
      proformaProgress,
      rides: resultRows(rideSummary),
      articleLines: articleRows,
      totals,
      loadingRides: loadingRides.length,
      dispatchedRides: dispatchedRides.length,
      totalRides: allRides.length,
      blockers:
        loadingRides.length > 0
          ? [
              `${loadingRides.length} truck ride(s) are still in LOADING status. All rides must be DISPATCHED before generating an invoice.`,
            ]
          : [],
      mismatchedArticles: mismatches,
      canGenerate: parseInt(totals?.totalBales || "0") > 0 && loadingRides.length === 0,
    });
  } catch (err: unknown) {
    sendHttpError(res, err);
  }
}
