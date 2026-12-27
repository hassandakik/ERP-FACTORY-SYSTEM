import { db } from "../../../../db";
import { loadPostedTripPoSourceTx, findTripPoExportTx } from "../loadingDispatchPoExportData";
import {
  fail,
  ensureExistingIsSame,
} from "../../../../routes/factory/customer-orders/loading-dispatch-po-export/loadingDispatchPoExportRoutesHelpers";
import {
  buildTripPoExport,
  type TripPoExportChoice,
} from "../loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import type { TripPoScope } from "../TripPoScope";

interface PrepareTripPoDownloadInput {
  scope: TripPoScope;
  data: Record<string, unknown>;
  choice: TripPoExportChoice;
}

export function prepareTripPoDownload({ scope, data, choice }: PrepareTripPoDownloadInput) {
  return db.transaction(async (tx) => {
    const source = await loadPostedTripPoSourceTx(tx, scope);
    if (source.sourceFingerprint !== data.expectedSourceFingerprint || source.revision !== data.expectedRevision) {
      fail("TRIP_PO_SOURCE_CHANGED", "Trip was updated since the workbook preview", 409);
    }
    const exportData = buildTripPoExport(source, choice);
    if (exportData.exportFingerprint !== data.expectedExportFingerprint) {
      fail("PO_PREVIEW_CHANGED", "ERP rates, charges or supplier changed; preview the file again", 409);
    }
    const prior = await findTripPoExportTx(tx, scope, source.financialId);
    await ensureExistingIsSame(prior, source, exportData);
    return { source, exportData };
  });
}
