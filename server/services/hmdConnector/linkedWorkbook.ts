import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import type { LinkedPurchaseRequest, PurchaseDocument } from "hmd-system-connector/purchasing";
import type { WorkbookPreview } from "../intercompany/container-trading-workbook/containerTradingWorkbook";

function fileDigests(fileSha256: string) {
  const sha = Buffer.from(fileSha256, "base64url");
  if (sha.length !== 32) throw new Error("Invalid HMD linked workbook digest");
  return {
    sha256: sha.toString("hex"),
    // The connector vault exposes the immutable SHA-256 rather than the source
    // bytes. Derive the legacy duplicate key from that file identity so two
    // different workbooks with the same normalized rows remain distinguishable.
    md5: createHash("md5").update(sha).digest("hex"),
  };
}

export function workbookPreview(
  request: LinkedPurchaseRequest,
  document: PurchaseDocument,
  fileSha256: string
): WorkbookPreview {
  if (new Decimal(document.charges.otherCharges).gt(0)) {
    throw new Error("Linked purchase other charges are not supported by the canonical workbook service");
  }
  const digests = fileDigests(fileSha256);
  const sourceOrders = [...new Set(document.items.map((line) => line.poNumber))];
  return {
    fileName: `hmd-linked-${digests.sha256.slice(0, 24)}.xlsx`,
    sha256: digests.sha256,
    md5: digests.md5,
    rowCount: document.items.length + 1,
    containers: [
      {
        containerNumber: request.containerNumber,
        supplierCode: document.supplierCode,
        itemsCount: document.items.length,
        posCount: sourceOrders.length,
        itemsTotal: Number(document.itemsTotal),
        charges: {
          freight: Number(document.charges.freight),
          surcharge: Number(document.charges.surcharge),
          fumigation: Number(document.charges.fumigation),
          documentCharges: Number(document.charges.documentCharges),
          discount: Number(document.charges.discount),
        },
        chargesTotal: Number(document.chargesTotal),
        grandTotal: Number(document.grandTotal),
        pos: sourceOrders,
        items: document.items.map((line) => ({
          rowNum: line.row,
          poNumber: line.poNumber,
          containerNumber: request.containerNumber,
          supplierCode: document.supplierCode,
          barcode: line.barcode,
          stockItemId: null,
          itemName: line.itemName,
          quantity: Number(line.quantity),
          rate: Number(line.rate),
          lineTotal: Number(line.lineTotal),
          currency: "USD",
          currencyExplicit: true,
          freight: 0,
          surcharge: 0,
          fumigation: 0,
          discount: 0,
          documentCharges: 0,
        })),
      },
    ],
  };
}
