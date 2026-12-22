import { readConsolidatedDetails, financialSchemaReady } from "./dispatchOverviewChecks";
/**
 * Phase 9 — one read-only, company-scoped Factory dispatch order dashboard.
 * Physical scans, frozen POST amounts, order-level charges, export evidence,
 * and signed invoice are displayed as separate evidence (never double-counted).
 *
 * No migrations or startup DDL. Before the user's manual financial SQL, return
 * useful physical status plus a visible SCHEMA_PENDING warning, not fake $0.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import type { FactoryDispatchOrderOverview } from "./loadingDispatchOrderOverviewDataTypes";
import { amount, integer, moneySum, stamp, str, txt } from "./loadingDispatchOrderOverviewDataHelpers";
import { finishFactoryDispatchOrderOverviewTx } from "./loadingDispatchOrderOverviewDataFinish";

export type { FactoryDispatchOrderOverview } from "./loadingDispatchOrderOverviewDataTypes";

const rows = async (tx: DbTransaction, stmt: ReturnType<typeof sql>) => resultRows(await tx.execute(stmt));

export async function loadFactoryDispatchOrderOverviewTx(
  tx: DbTransaction,
  companyId: number,
  orderId: number
): Promise<FactoryDispatchOrderOverview | null> {
  const [order] = await rows(
    tx,
    sql`
    SELECT co.id,co.status,co.container_number AS "containerNumber",
       co.invoice_number AS "invoiceNumber",co.grand_total::text AS "grandTotal",
       co.deleted_at AS "deletedAt",c.legal_name AS "customerName"
      FROM customer_orders co
      LEFT JOIN customers c ON c.id=co.customer_id AND c.company_id=co.company_id
     WHERE co.company_id=${companyId} AND co.id=${orderId} LIMIT 1
  `
  );
  if (!order) return null;
  const [schema] = await rows(
    tx,
    sql`
    SELECT to_regclass('public.factory_dispatch_trip_financials') IS NOT NULL AS "financial",
           to_regclass('public.factory_dispatch_order_consolidations') IS NOT NULL AS "consolidations",
           to_regclass('public.factory_dispatch_trip_exports') IS NOT NULL AS "exports",
           to_regclass('public.factory_dispatch_trip_charges') IS NOT NULL AS "charges"
  `
  );
  const schemaReady = financialSchemaReady(schema);
  const physical = await rows(
    tx,
    sql`
    SELECT d.id::text AS id,d.dispatch_number AS "dispatchNumber",
      d.status,d.notes,d.closed_at AS "closedAt",
      COALESCE(sc."scannedBales",0)::integer AS "scannedBales",
      COALESCE(sc."scannedWeightKg",0)::text AS "scannedWeightKg"
     FROM factory_loading_dispatches d
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::integer AS "scannedBales",
              COALESCE(SUM(s.weight_kg),0) AS "scannedWeightKg"
         FROM factory_loading_dispatch_scans s
        WHERE s.company_id=d.company_id AND s.order_id=d.order_id
          AND s.dispatch_id=d.id AND s.removed_at IS NULL
     ) sc ON TRUE
    WHERE d.company_id=${companyId} AND d.order_id=${orderId}
      AND d.status <> 'CANCELLED'
    ORDER BY d.dispatch_number ASC,d.id ASC
  `
  );
  const [scanStats] = await rows(
    tx,
    sql`
    SELECT
     (SELECT COUNT(*)::integer FROM customer_order_bales cob WHERE cob.order_id=${orderId}) AS "loadingBales",
     (SELECT COUNT(DISTINCT s.bale_id)::integer
        FROM factory_loading_dispatch_scans s WHERE s.company_id=${companyId}
        AND s.order_id=${orderId} AND s.removed_at IS NULL) AS "uniqueScannedBales",
     (SELECT COUNT(*)::integer FROM customer_order_bales cob
       WHERE cob.order_id=${orderId} AND NOT EXISTS (
         SELECT 1 FROM factory_loading_dispatch_scans s
          WHERE s.company_id=${companyId} AND s.order_id=${orderId}
            AND s.bale_id=cob.bale_id AND s.removed_at IS NULL)) AS "unshippedBales",
     (SELECT COUNT(*)::integer FROM factory_loading_dispatch_scans s
       WHERE s.company_id=${companyId} AND s.order_id=${orderId}
         AND s.removed_at IS NULL AND NOT EXISTS (
          SELECT 1 FROM customer_order_bales cob
          WHERE cob.order_id=${orderId} AND cob.bale_id=s.bale_id)) AS "unexpectedScannedBales"
  `
  );
  // prettier-ignore
  const summary={
    tripCount:physical.length,
    closedTrips:physical.filter(t=>t.status==="CLOSED").length,
    openTrips:physical.filter(t=>t.status!=="CLOSED").length,
    originalLoadingBales:integer(scanStats?.loadingBales),
    scannedBales:physical.reduce((n,t)=>n+integer(t.scannedBales),0),
    uniqueScannedBales:integer(scanStats?.uniqueScannedBales),
    unshippedBales:integer(scanStats?.unshippedBales),
    unexpectedScannedBales:integer(scanStats?.unexpectedScannedBales),
    goodsSubtotal:null as string|null,
    billableCharges:null as string|null,
    discounts:null as string|null,
    tripCustomerTotal:null as string|null,
    originalOrderCharges:null as string|null,
    invoiceTotal:null as string|null,
    internalExpenses:null as string|null,
    generatedPoFiles:0,signed:false,finalized:false,invoiceConsistent:false,
  };
  const notices: string[] = [];
  const trips: FactoryDispatchOrderOverview["trips"] = physical.map((t) => ({
    id: str(t.id),
    dispatchNumber: integer(t.dispatchNumber),
    status: str(t.status),
    notes: txt(t.notes),
    closedAt: stamp(t.closedAt),
    scannedBales: integer(t.scannedBales),
    scannedWeightKg: str(t.scannedWeightKg),
    financialStatus: "NOT_INSTALLED",
    postingRevision: 0,
    postingId: null,
    goodsSubtotal: null,
    billableCharges: null,
    discounts: null,
    customerTotal: null,
    postedAt: null,
    exportedAt: null,
    poNumber: null,
    erpContainerNumber: null,
    supplierCode: null,
    erpImportStatus: "NOT_EXPORTED",
  }));
  let invoice: FactoryDispatchOrderOverview["invoice"] = null;
  const charges: FactoryDispatchOrderOverview["charges"] = [];
  if (!schemaReady) {
    notices.push(
      "Financial dashboard needs the final manually applied TablePlus SQL. Physical trip progress is shown; financial amounts are intentionally unavailable."
    );
    return {
      generatedAt: new Date().toISOString(),
      schemaReady,
      companyId,
      order: {
        id: orderId,
        status: str(order.status),
        containerNumber: txt(order.containerNumber),
        customerName: txt(order.customerName),
        invoiceNumber: txt(order.invoiceNumber),
        grandTotal: amount(order.grandTotal),
        deleted: Boolean(order.deletedAt),
      },
      summary,
      invoice,
      trips,
      charges,
      notices,
    };
  }
  // Phase 7/8 columns may be absent on an older partial migration. Check
  // separately to avoid breaking a physical-only dashboard.
  const [columns] = await rows(
    tx,
    sql`
    SELECT EXISTS(
      SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='factory_dispatch_order_consolidations'
         AND column_name='finalization_details'
    ) AS "invoiceReady",
    EXISTS(
      SELECT 1 FROM information_schema.columns
       WHERE table_schema='public' AND table_name='factory_dispatch_order_consolidations'
         AND column_name='reconciled_at'
    ) AS "approvalReady"
  `
  );
  const consolidated =
    columns?.invoiceReady === true && columns?.approvalReady === true
      ? (
          await rows(
            tx,
            sql`
      SELECT status,invoice_number AS "invoiceNumber",
        reconciled_at AS "signedAt",reconciled_by_user_id AS "signedBy",
        finalized_at AS "finalizedAt",included_posting_ids AS "postingIds",
        finalization_details AS "details"
      FROM factory_dispatch_order_consolidations
      WHERE company_id=${companyId} AND order_id=${orderId} LIMIT 1
    `
          )
        )[0]
      : null;
  if (columns?.approvalReady !== true || columns?.invoiceReady !== true) {
    notices.push(
      "The Phase 7/8 TablePlus sign-off columns are not installed yet. Approval and final invoice details are unavailable."
    );
  }
  const updateNotices = () => {
    if (consolidated) {
      const details = readConsolidatedDetails(consolidated);
      const finalized = consolidated.status === "FINALIZED";
      summary.signed = Boolean(consolidated.signedAt);
      summary.finalized = finalized;
      summary.invoiceConsistent =
        finalized && order.status === "FINALIZED" && str(consolidated.invoiceNumber) === str(order.invoiceNumber);
      invoice = {
        status: str(consolidated.status),
        invoiceNumber: txt(consolidated.invoiceNumber),
        signedAt: stamp(consolidated.signedAt),
        signedBy: txt(consolidated.signedBy),
        finalizedAt: stamp(consolidated.finalizedAt),
        includedPostingIds: Array.isArray(consolidated.postingIds) ? consolidated.postingIds.map(String) : [],
        finalizationVoucherIds: Array.isArray(details.voucherIds) ? details.voucherIds.map(String) : [],
      };
      if (finalized && !summary.invoiceConsistent) {
        notices.push(
          "The signed combined invoice does not match the original order's invoice identity. Accounting review is required."
        );
      }
    }
  };
  updateNotices();
  for (const trip of trips) trip.financialStatus = "UNPOSTED";
  // Only cancelled trips with completed reversals belong solely to history;
  // preserve warnings for missing physical trips or other financial statuses.
  const financial = await rows(
    tx,
    sql`
    SELECT f.dispatch_id::text AS "dispatchId",f.status AS "financialStatus",
      f.posting_revision AS revision,
      f.goods_subtotal::text AS goods,
      f.billable_charges_total::text AS billable,
      f.discount_total::text AS discounts,f.customer_total::text AS total,
      f.posted_at AS "postedAt",p.id::text AS "postingId",
      e.exported_at AS "exportedAt",e.po_number AS "poNumber",
      e.erp_container_number AS "erpContainerNumber",e.supplier_code AS "supplierCode"
    FROM factory_dispatch_trip_financials f
    LEFT JOIN factory_dispatch_trip_postings p ON p.company_id=f.company_id
      AND p.order_id=f.order_id AND p.dispatch_id=f.dispatch_id
      AND p.financial_id=f.id AND p.posting_revision=f.posting_revision AND p.kind='POST'
    LEFT JOIN factory_dispatch_trip_exports e ON e.company_id=f.company_id
      AND e.order_id=f.order_id AND e.dispatch_id=f.dispatch_id AND e.financial_id=f.id
    WHERE f.company_id=${companyId} AND f.order_id=${orderId}
      AND NOT EXISTS (
        SELECT 1 FROM factory_loading_dispatches archived
         WHERE archived.id=f.dispatch_id AND archived.company_id=f.company_id
           AND archived.order_id=f.order_id AND archived.status='CANCELLED'
           AND f.status='REVERSED'
      )
    ORDER BY f.dispatch_id ASC
  `
  );
  const postedRows: Record<string, unknown>[] = [];
  for (const row of financial) {
    const trip = trips.find((t) => t.id === str(row.dispatchId));
    if (!trip) {
      notices.push("A financial trip exists without a matching physical dispatch record.");
      continue;
    }
    trip.financialStatus = str(row.financialStatus);
    trip.postingRevision = integer(row.revision);
    trip.postingId = txt(row.postingId);
    trip.postedAt = stamp(row.postedAt);
    trip.exportedAt = stamp(row.exportedAt);
    trip.poNumber = txt(row.poNumber);
    trip.erpContainerNumber = txt(row.erpContainerNumber);
    trip.supplierCode = txt(row.supplierCode);
    trip.erpImportStatus = row.exportedAt ? "NOT_TRACKED_MANUAL" : "NOT_EXPORTED";
    const updatePostedRows = () => {
      if (["POSTED", "CONSOLIDATED"].includes(trip.financialStatus)) {
        postedRows.push(row);
        trip.goodsSubtotal = amount(row.goods);
        trip.billableCharges = amount(row.billable);
        trip.discounts = amount(row.discounts);
        trip.customerTotal = amount(row.total);
        if (!trip.postingId) notices.push("A financial trip has no signed POST record.");
      }
    };
    updatePostedRows();
  }
  summary.generatedPoFiles = trips.filter((t) => t.exportedAt !== null).length;
  summary.goodsSubtotal = moneySum(postedRows.map((r) => r.goods));
  summary.billableCharges = moneySum(postedRows.map((r) => r.billable));
  summary.discounts = moneySum(postedRows.map((r) => r.discounts));
  summary.tripCustomerTotal = moneySum(postedRows.map((r) => r.total));
  return finishFactoryDispatchOrderOverviewTx(tx, rows, {
    companyId,
    orderId,
    order,
    schemaReady,
    consolidated,
    summary,
    invoice,
    trips,
    charges,
    notices,
  });
}
