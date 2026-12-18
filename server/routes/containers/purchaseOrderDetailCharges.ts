import type { PurchaseOrder, containerCharges } from "@shared/schema";
import { toMoney } from "../../lib/money";

// Charge fields shown by the purchase order detail read (GET /api/purchase-orders/:id).

type PoChargeFields = {
  freight: string;
  surcharge: string;
  fumigation: string;
  documentCharges: string;
  discount: string;
  otherCharges: string;
};

/**
 * The PO's stored charges as plain numbers, and whether they are all zero on a
 * PO whose charges were never explicitly edited (then container charges apply).
 */
export function storedPoCharges(po: PurchaseOrder): { finalCharges: PoChargeFields; noStoredCharges: boolean } {
  const poFreight = toMoney(po.freight).toNumber();
  const poSurcharge = toMoney(po.surcharge).toNumber();
  const poFumigation = toMoney(po.fumigation).toNumber();
  const poDocCharges = toMoney(po.documentCharges).toNumber();
  const poDiscount = toMoney(po.discount).toNumber();
  const poOtherCharges = toMoney(po.otherCharges).toNumber();

  const finalCharges = {
    freight: poFreight.toString(),
    surcharge: poSurcharge.toString(),
    fumigation: poFumigation.toString(),
    documentCharges: poDocCharges.toString(),
    discount: poDiscount.toString(),
    otherCharges: poOtherCharges.toString(),
  };
  const noStoredCharges =
    poFreight === 0 &&
    poSurcharge === 0 &&
    poFumigation === 0 &&
    poDocCharges === 0 &&
    poDiscount === 0 &&
    poOtherCharges === 0 &&
    !po.chargesEdited;
  return { finalCharges, noStoredCharges };
}

const containerChargeField: Record<string, keyof PoChargeFields> = {
  Freight: "freight",
  Surcharge: "surcharge",
  Fumigation: "fumigation",
  "Document Charges": "documentCharges",
  Discount: "discount",
  "Other Charges": "otherCharges",
};

/** Overwrites each charge with the absolute amount of the matching container charge. */
export function applyContainerCharges(
  finalCharges: PoChargeFields,
  containerChargesData: Pick<typeof containerCharges.$inferSelect, "amount" | "chargeType">[]
): void {
  for (const charge of containerChargesData) {
    const amount = toMoney(charge.amount).toNumber();
    const field = Object.hasOwn(containerChargeField, charge.chargeType)
      ? containerChargeField[charge.chargeType]
      : undefined;
    if (field) finalCharges[field] = Math.abs(amount).toString();
  }
}

/** A linked PO shows its own stored charges, never container charges. */
export function linkedPoCharges(po: PurchaseOrder): PoChargeFields {
  return {
    freight: po.freight ?? "0",
    surcharge: po.surcharge ?? "0",
    fumigation: po.fumigation ?? "0",
    documentCharges: po.documentCharges ?? "0",
    discount: po.discount ?? "0",
    otherCharges: po.otherCharges ?? "0",
  };
}

/** Every local line and every trade line link pair up one-to-one. */
export function linkedRowsCoverEveryLine(
  rows: { localLineId: number }[],
  linkCount: number,
  localLineCount: number
): boolean {
  return (
    rows.length > 0 &&
    rows.length === linkCount &&
    rows.length === localLineCount &&
    new Set(rows.map((r) => r.localLineId)).size === rows.length
  );
}
