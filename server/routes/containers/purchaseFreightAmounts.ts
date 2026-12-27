import { toMoney } from "../../lib/money";
import { calcPoAmountsExact } from "../../services/containers/poAmounts";
import { differsByMoreThanTolerance as differs } from "../../services/containers/updateIntercoParentVoucherAmount";
import { storedCents } from "../../services/containers/containerChargeSync";
import type { Request } from "express";

import type { storage } from "../../storage";
type Order = NonNullable<Awaited<ReturnType<typeof storage.getPurchaseOrderByIdForCompany>>>;
export function purchaseFreightAmounts(req: Pick<Request, "body">, existingPO: Order) {
  // Check if any charges changed - need to update voucher entries
  const { newFreight, newSurcharge, newFumigation, newDocumentCharges, newDiscount, newOtherCharges, newItemsTotal } =
    editedCharges(req, existingPO);

  const poChargeRows = [
    { chargeType: "Freight", amount: newFreight },
    { chargeType: "Surcharge", amount: newSurcharge },
    { chargeType: "Fumigation", amount: newFumigation },
    { chargeType: "Document Charges", amount: newDocumentCharges },
    { chargeType: "Discount", amount: newDiscount.negated() }, // Discount stored as negative
    { chargeType: "Other Charges", amount: newOtherCharges },
  ];

  const { newFreightPaidBy, newFreightOwnAccountId, newFreightParentAccountId, oldFreightPaidBy } = freightAccounts(
    req,
    existingPO
  );
  // Use centralised calculator — single source of truth for both branches
  const { grossTotal: newGrandTotal, intercoTotal: supplierTotal } = calcPoAmountsExact({
    itemsTotal: newItemsTotal,
    freight: newFreight,
    surcharge: newSurcharge,
    fumigation: newFumigation,
    documentCharges: newDocumentCharges,
    discount: newDiscount,
    otherCharges: newOtherCharges,
    freightPaidBy: newFreightPaidBy,
  });
  const { oldFreight, oldGrandTotal, oldSupplierTotal } = previousTotals(existingPO, oldFreightPaidBy);
  const freightPaidByChanged = newFreightPaidBy !== oldFreightPaidBy;
  const freightOwnAccountChanged = newFreightOwnAccountId !== (existingPO.freightOwnAccountId ?? null);
  const freightParentAccountChanged = newFreightParentAccountId !== (existingPO.freightParentAccountId ?? null);

  const totals = localVoucherTotals({
    newFreightPaidBy,
    newFreight,
    newFreightOwnAccountId,
    newFreightParentAccountId,
    oldFreightPaidBy,
    newGrandTotal,
    supplierTotal,
    oldGrandTotal,
    oldSupplierTotal,
  });
  const freightVoucherNeedsUpdate =
    newFreightPaidBy === "own" && (freightPaidByChanged || freightOwnAccountChanged || differs(newFreight, oldFreight));
  const freightParentVoucherNeedsUpdate =
    freightPaidByChanged ||
    freightParentAccountChanged ||
    (newFreightPaidBy === "parent" && differs(newFreight, oldFreight));

  return {
    newFreight,
    newSurcharge,
    newFumigation,
    newDocumentCharges,
    newDiscount,
    newOtherCharges,
    newItemsTotal,
    poChargeRows,
    newFreightPaidBy,
    newFreightOwnAccountId,
    newFreightParentAccountId,
    oldFreightPaidBy,
    newGrandTotal,
    supplierTotal,
    freightPaidByChanged,
    freightOwnAccountChanged,
    ...totals,
    freightVoucherNeedsUpdate,
    freightParentVoucherNeedsUpdate,
  };
}

function freightAccounts(req: Pick<Request, "body">, existingPO: Order) {
  // Freight paid-by-own / parent: supplier voucher total excludes freight
  const newFreightPaidBy: string = req.body.freightPaidBy ?? existingPO.freightPaidBy ?? "supplier";
  const newFreightOwnAccountId = editedAccount(req.body.freightOwnAccountId, existingPO.freightOwnAccountId);
  const newFreightParentAccountId = editedAccount(req.body.freightParentAccountId, existingPO.freightParentAccountId);
  const oldFreightPaidBy: string = existingPO.freightPaidBy ?? "supplier";
  return { newFreightPaidBy, newFreightOwnAccountId, newFreightParentAccountId, oldFreightPaidBy };
}
function editedAccount(value: unknown, previous: number | null) {
  if (value === undefined) return previous ?? null;
  return value === null ? null : Number(value);
}
function localVoucherTotals({
  newFreightPaidBy,
  newFreight,
  newFreightOwnAccountId,
  newFreightParentAccountId,
  oldFreightPaidBy,
  newGrandTotal,
  supplierTotal,
  oldGrandTotal,
  oldSupplierTotal,
}: ReturnType<typeof freightAccounts> &
  Record<
    "newFreight" | "newGrandTotal" | "supplierTotal" | "oldGrandTotal" | "oldSupplierTotal",
    ReturnType<typeof storedCents>
  >) {
  // Determine embedded-freight state (freight lives inside the purchase voucher)
  const newHasOwnFreight = newFreightPaidBy === "own" && newFreight.gt(0) && !!newFreightOwnAccountId;
  const newHasParentFreight = newFreightPaidBy === "parent" && newFreight.gt(0) && !!newFreightParentAccountId;
  const newHasEmbeddedFreight = newHasOwnFreight || newHasParentFreight;
  // Local voucher total = grossTotal when freight is parent-paid (child always owes
  // the parent the full amount including freight, regardless of whether the freight
  // account has been configured yet) or when freight is own-embedded.
  const newLocalVoucherTotal =
    newHasEmbeddedFreight || (newFreightPaidBy === "parent" && newFreight.gt(0)) ? newGrandTotal : supplierTotal;
  const oldHasEmbeddedFreight = ["own", "parent"].includes(oldFreightPaidBy);
  const oldLocalVoucherTotal = oldHasEmbeddedFreight ? oldGrandTotal : oldSupplierTotal;
  return { newHasOwnFreight, newHasParentFreight, newLocalVoucherTotal, oldLocalVoucherTotal };
}

function editedCharges(req: Pick<Request, "body">, existingPO: Order) {
  const newFreight = storedCents(req.body.freight ?? existingPO.freight);
  const newSurcharge = storedCents(req.body.surcharge ?? existingPO.surcharge);
  const newFumigation = storedCents(req.body.fumigation ?? existingPO.fumigation);
  const newDocumentCharges = storedCents(req.body.documentCharges ?? existingPO.documentCharges);
  const newDiscount = storedCents(req.body.discount ?? existingPO.discount);
  const newOtherCharges = storedCents(req.body.otherCharges ?? existingPO.otherCharges);
  const newItemsTotal = storedCents(req.body.itemsTotal ?? existingPO.itemsTotal);
  return { newFreight, newSurcharge, newFumigation, newDocumentCharges, newDiscount, newOtherCharges, newItemsTotal };
}

function previousTotals(existingPO: Order, oldFreightPaidBy: string) {
  const oldFreight = toMoney(existingPO.freight);
  const oldSurcharge = toMoney(existingPO.surcharge);
  const oldFumigation = toMoney(existingPO.fumigation);
  const oldDocumentCharges = toMoney(existingPO.documentCharges);
  const oldDiscount = toMoney(existingPO.discount);
  const oldOtherCharges = toMoney(existingPO.otherCharges);
  const oldItemsTotal = toMoney(existingPO.itemsTotal);
  const { grossTotal: oldGrandTotal, intercoTotal: oldSupplierTotal } = calcPoAmountsExact({
    itemsTotal: oldItemsTotal,
    freight: oldFreight,
    surcharge: oldSurcharge,
    fumigation: oldFumigation,
    documentCharges: oldDocumentCharges,
    discount: oldDiscount,
    otherCharges: oldOtherCharges,
    freightPaidBy: oldFreightPaidBy,
  });
  return { oldFreight, oldGrandTotal, oldSupplierTotal };
}
