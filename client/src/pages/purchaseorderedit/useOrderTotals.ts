// Extracted from ./usePurchaseOrderEditState.ts
import { useDraftChanges } from "@/hooks/use-draft-changes";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { linkedLineAmount, sumLinkedAmounts } from "@shared/linkedPurchaseOrderAmounts";
import { useMemo } from "react";
import { usePurchaseOrderEditData } from "./usePurchaseOrderEditData";

export function useOrderEscape(data: ReturnType<typeof usePurchaseOrderEditData>) {
  const {
    showItemSidebar,
    setShowItemSidebar,
    isNew,
    po,
    poNumber,
    currency,
    status,
    items,
    freight,
    surcharge,
    fumigation,
    documentCharges,
    discount,
    otherCharges,
    freightPaidBy,
    freightOwnAccountId,
    freightParentAccountId,
    adjustmentReason,
    adjustmentReference,
    adjustmentConfirmed,
    freightCreditorSelection,
    freightCreditorConfirmed,
  } = data;
  useEscapeBack(showItemSidebar ? () => setShowItemSidebar(false) : null, { priority: "layer" });
  useDraftChanges(
    () => ({
      poNumber,
      currency,
      status,
      items,
      freight,
      surcharge,
      fumigation,
      documentCharges,
      discount,
      otherCharges,
      freightPaidBy,
      freightOwnAccountId,
      freightParentAccountId,
      adjustmentReason,
      adjustmentReference,
      adjustmentConfirmed,
      freightCreditorSelection,
      freightCreditorConfirmed,
    }),
    isNew || Boolean(po)
  );
}

export function useOrderTotals(data: ReturnType<typeof usePurchaseOrderEditData>) {
  const { items, po, freight, surcharge, fumigation, documentCharges, discount, otherCharges } = data;
  const lineTotals = useMemo(
    () =>
      items.map((item) => {
        const original = po?.linkedEdit ? po.items.find((row) => row.id === item.id) : undefined;
        if (
          original?.lineTotal != null &&
          Number(original.quantity) === Number(item.quantity) &&
          Number(original.rate) === Number(item.rate)
        )
          return original.lineTotal;
        if (po?.linkedEdit) return linkedLineAmount(item.quantity, item.rate) ?? "0.00";
        const quantity = parseFloat(item.quantity) || 0;
        const rate = parseFloat(item.rate) || 0;
        return (quantity * rate).toFixed(2);
      }),
    [items, po]
  );

  const itemsTotal = useMemo(
    () =>
      po?.linkedEdit
        ? (sumLinkedAmounts(lineTotals) ?? "0.00")
        : lineTotals.reduce((sum, total) => sum + parseFloat(total), 0).toFixed(2),
    [lineTotals, po?.linkedEdit]
  );

  const chargesTotal = useMemo(() => {
    if (po?.linkedEdit)
      return (
        sumLinkedAmounts([
          freight || "0",
          surcharge || "0",
          fumigation || "0",
          documentCharges || "0",
          "-" + (discount || "0"),
          otherCharges || "0",
        ]) ?? "0.00"
      );
    const freightAmount = parseFloat(freight) || 0;
    const surchargeAmount = parseFloat(surcharge) || 0;
    const fumigationAmount = parseFloat(fumigation) || 0;
    const documentChargesAmount = parseFloat(documentCharges) || 0;
    const discountAmount = parseFloat(discount) || 0;
    const otherChargesAmount = parseFloat(otherCharges) || 0;
    return (
      freightAmount +
      surchargeAmount +
      fumigationAmount +
      documentChargesAmount -
      discountAmount +
      otherChargesAmount
    ).toFixed(2);
  }, [freight, surcharge, fumigation, documentCharges, discount, otherCharges, po?.linkedEdit]);

  const grandTotal = useMemo(
    () =>
      po?.linkedEdit
        ? (sumLinkedAmounts([itemsTotal, chargesTotal]) ?? "0.00")
        : (parseFloat(itemsTotal) + parseFloat(chargesTotal)).toFixed(2),
    [itemsTotal, chargesTotal, po?.linkedEdit]
  );
  return { lineTotals, itemsTotal, chargesTotal, grandTotal };
}
