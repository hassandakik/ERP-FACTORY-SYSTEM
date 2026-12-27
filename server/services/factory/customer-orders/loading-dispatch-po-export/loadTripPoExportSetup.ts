import { db } from "../../../../db";
import { loadPostedTripPoSourceTx, findTripPoExportTx } from "../loadingDispatchPoExportData";
import {
  tripErpPoNumber,
  tripErpContainerNumber,
  groupFrozenTripArticles,
  suggestedErpPoCharges,
} from "../loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import type { TripPoScope } from "../TripPoScope";

export function loadTripPoExportSetup(scope: TripPoScope) {
  return db.transaction(async (tx) => {
    const source = await loadPostedTripPoSourceTx(tx, scope);
    const prior = await findTripPoExportTx(tx, scope, source.financialId);
    return {
      status: source.status,
      revision: source.revision,
      sourceFingerprint: source.sourceFingerprint,
      factoryCustomerTotal: source.customerTotal,
      factoryGoodsSubtotal: source.goodsSubtotal,
      poNumber: tripErpPoNumber(scope.companyId, scope.orderId, scope.dispatchId),
      containerNumber: tripErpContainerNumber(scope.companyId, scope.orderId, scope.dispatchId),
      articles: groupFrozenTripArticles(source),
      suggested: suggestedErpPoCharges(source),
      previousExport: prior,
      importInstructions:
        "Download the PO Import .xlsx file, then open Normal ERP → PO Import, upload, validate, select the ERP supplier, and manually import. Downloading does not create an ERP supplier balance.",
    };
  });
}
