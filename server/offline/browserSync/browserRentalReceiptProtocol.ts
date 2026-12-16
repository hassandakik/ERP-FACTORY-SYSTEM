import { BROWSER_RENT_RECEIPT_KIND, parseBrowserRentalReceipt } from "@shared/browserTransactionInput";
import { hashEvidence } from "../../edge/edgeSyncStageProtocol.mjs";
import type { PreparedOperation } from "./browserSyncApplyTypes";

export function validateBrowserRentalReceiptEvent(event:PreparedOperation["event"]) {
  const p=event.payload;
  const receipt=parseBrowserRentalReceipt(p.receipt);
  if(event.kind!==BROWSER_RENT_RECEIPT_KIND || p.kind!==event.kind ||
     Object.keys(p).sort().join(",")!=="actorUserId,actorUsername,businessDate,companyId,kind,localRef,receipt,requestId" ||
     p.requestId!==event.operationId || p.companyId!==event.companyId || receipt.companyId!==event.companyId ||
     receipt.clientRequestId!==event.operationId || p.actorUserId!==event.actorUserId ||
     typeof p.actorUsername!=="string" || !p.actorUsername.trim() || p.localRef!==event.localRef ||
     p.businessDate!==receipt.paymentDate || hashEvidence(p)!==event.payloadSha256) {
    throw new Error("OFFLINE_BROWSER_INPUT_INVALID");
  }
  return receipt;
}
