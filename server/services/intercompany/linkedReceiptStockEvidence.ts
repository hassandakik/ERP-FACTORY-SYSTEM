import type { ExactInventoryReceiptImage } from "../../inventoryHelperCreateNegativeLayer";
import { auditDigest } from "./payment-core/cutoverAuditCore";

const cents = /^(\d+)\.(\d{2})$/;
const quantity = /^(\d+)\.(\d{3})$/;
const rate = /^\d+\.\d{7}$/;
const signedCents = /^(-?\d+)\.(\d{2})$/;
const signedQuantity = /^(-?\d+)\.(\d{3})$/;
const id = (value: number) => Number.isSafeInteger(value) && value > 0;

function integer(value: string, format: RegExp) {
  const parts = format.exec(value);
  if (!parts) throw new Error("Invalid exact linked receipt stock image");
  return BigInt(parts[1] + parts[2]);
}

export function linkedReceiptStockEvidence(input: {
  companyId: number;
  receiptId: number;
  locationId: number;
  stockItemId: number;
  movementId: number;
  receivedQuantity: string;
  receivedValue: string;
  /** Gross receipt and independently measured settlement, when explicitly approved. */
  settlement?: { grossValue: string; cogsVariance: string };
  image: ExactInventoryReceiptImage | undefined;
}) {
  const {
    companyId,
    receiptId,
    locationId,
    stockItemId,
    movementId,
    receivedQuantity,
    receivedValue,
    settlement,
    image,
  } = input;
  if (
    !image ||
    ![companyId, receiptId, locationId, stockItemId, movementId].every(id)
  ) {
    throw new Error("Missing linked receipt stock evidence");
  }
  const { before, after, existedBefore } = image;
  const beforeQty = integer(before.quantity, settlement ? signedQuantity : quantity);
  const beforeValue = integer(before.totalValue, settlement ? signedCents : cents);
  const afterQty = integer(after.quantity, settlement ? signedQuantity : quantity);
  const afterValue = integer(after.totalValue, settlement ? signedCents : cents);
  const deltaQty = integer(receivedQuantity, quantity);
  const deltaValue = integer(receivedValue, settlement ? signedCents : cents);
  if (
    settlement &&
    deltaValue + integer(settlement.cogsVariance, signedCents) !== integer(settlement.grossValue, cents)
  ) {
    throw new Error("Linked receipt settlement does not conserve the gross landed cost");
  }
  if (
    afterQty - beforeQty !== deltaQty ||
    deltaQty === 0n ||
    afterValue - beforeValue !== deltaValue ||
    !rate.test(before.costMemory) ||
    !rate.test(after.costMemory) ||
    (!existedBefore && (beforeQty !== 0n || beforeValue !== 0n))
  ) {
    throw new Error(
      "Linked receipt stock image does not reproduce the posted movement",
    );
  }
  const data = {
    companyId,
    receiptId,
    locationId,
    stockItemId,
    movementId,
    receivedQuantity,
    receivedValue,
    ...(settlement ? { settlement } : {}),
    existedBefore,
    before,
    after,
  };
  return { ...data, digest: auditDigest(data) };
}
