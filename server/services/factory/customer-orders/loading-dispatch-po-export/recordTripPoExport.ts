import { db } from "../../../../db";
import {
  assertExportMigration,
  fail,
  ensureExistingIsSame,
} from "../../../../routes/factory/customer-orders/loading-dispatch-po-export/loadingDispatchPoExportRoutesHelpers";
import { loadPostedTripPoSourceTx, findTripPoExportTx } from "../loadingDispatchPoExportData";
import { hasRetailSackClaimTx } from "../../hasRetailSackClaimTx";
import {
  buildTripPoExport,
  type TripPoExportResult,
  type TripPoExportChoice,
} from "../loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import { tripExportPreview } from "./tripPoExportPreview";
import { resultRows } from "../../../../lib/queryResult";
import { sql } from "drizzle-orm";
import type { TripPoScope } from "../TripPoScope";
import type { PostedTripPoSource } from "../loading-dispatch-po-export-model/loadingDispatchPoExportModelHelpers";

interface RecordTripPoExportInput {
  scope: TripPoScope;
  initial: { source: PostedTripPoSource; exportData: TripPoExportResult };
  choice: TripPoExportChoice;
}

export function recordTripPoExport({ scope, initial, choice }: RecordTripPoExportInput) {
  return db.transaction(async (tx) => {
    await assertExportMigration(tx);
    // Recheck the signed trip and exact export content under the SAME
    // order->trip->financial lock before saving the irreversible identity.
    const source = await loadPostedTripPoSourceTx(tx, scope, true);
    if (await hasRetailSackClaimTx(tx, scope.companyId, source.financialId)) {
      fail(
        "TRIP_RETAIL_SACK_CLAIMED",
        "This trip contains a Retail sack reservation and cannot also be exported as an ERP PO",
        409
      );
    }
    if (
      source.sourceFingerprint !== initial.source.sourceFingerprint ||
      source.revision !== initial.source.revision ||
      source.financialId !== initial.source.financialId
    ) {
      fail("TRIP_PO_SOURCE_CHANGED", "Trip changed before ERP PO export could be recorded", 409);
    }
    const exact = buildTripPoExport(source, choice);
    if (exact.exportFingerprint !== initial.exportData.exportFingerprint) {
      fail("PO_PREVIEW_CHANGED", "ERP PO contents changed before export registration", 409);
    }
    const previous = await findTripPoExportTx(tx, scope, source.financialId);
    if (previous && (await ensureExistingIsSame(previous, source, exact))) {
      return { exportId: previous.id, replayed: true };
    }
    const previewJson = tripExportPreview(source, exact);
    const [inserted] = resultRows(
      await tx.execute(sql`
          INSERT INTO factory_dispatch_trip_exports
            (financial_id,company_id,order_id,dispatch_id,snapshot_revision,
             source_fingerprint,export_fingerprint,target_erp_company_id,
             supplier_code,po_number,erp_container_number,preview,exported_by_user_id)
          VALUES (
            ${source.financialId},${scope.companyId},${scope.orderId},${scope.dispatchId},
            ${source.revision},${source.sourceFingerprint},${exact.exportFingerprint},NULL,
            ${exact.supplierCode},${exact.poNumber},${exact.containerNumber},
            ${JSON.stringify(previewJson)}::jsonb,${scope.userId}
          )
          RETURNING id
        `)
    );
    const exportId = Number(inserted?.id);
    await tx.execute(sql`
          INSERT INTO factory_dispatch_financial_events
            (company_id,order_id,dispatch_id,financial_id,event_type,details,
             actor_user_id,actor_username)
          VALUES (
            ${scope.companyId},${scope.orderId},${scope.dispatchId},${source.financialId},
            'ERP_PO_FILE_GENERATED',
            ${JSON.stringify({
              exportId,
              exportFingerprint: exact.exportFingerprint,
              poNumber: exact.poNumber,
              containerNumber: exact.containerNumber,
              supplierCode: exact.supplierCode,
              rows: exact.rows.length,
              status: "MANUAL_ERP_IMPORT_NOT_CONFIRMED",
            })}::jsonb,${scope.userId},${scope.username}
          )
        `);
    return { exportId, replayed: false };
  });
}
