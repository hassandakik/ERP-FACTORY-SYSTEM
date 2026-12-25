import type { ParsedChargeRow, ParsedContainerCharges, ParsedItemRow } from "./poImportExcelParser";

/** A container's charges: its own charge rows when the sheet has them, otherwise the item columns summed. */
export function containerCharges(containerNumber: string, items: ParsedItemRow[], chargeRows: ParsedChargeRow[]) {
  // Get charges from rows or aggregate from columns
  const charges: ParsedContainerCharges = {
    freight: 0,
    surcharge: 0,
    fumigation: 0,
    discount: 0,
    documentCharges: 0,
  };

  // Check if charges are in separate rows
  const ownChargeRows = chargeRows.filter((c) => c.containerNumber === containerNumber);
  if (ownChargeRows.length > 0) {
    ownChargeRows.forEach((charge) => {
      const chargeType = (charge.chargeType || "").toLowerCase().replace(/[_\s]/g, "");
      switch (chargeType) {
        case "freight":
          charges.freight = charge.amount;
          break;
        case "surcharge":
          charges.surcharge = charge.amount;
          break;
        case "fumigation":
          charges.fumigation = charge.amount;
          break;
        case "discount":
          charges.discount = charge.amount;
          break;
        default:
          if (chargeType.includes("document")) charges.documentCharges = charge.amount;
      }
    });
  } else {
    // Aggregate from item row columns
    items.forEach((item) => {
      charges.freight += item.freight;
      charges.surcharge += item.surcharge;
      charges.fumigation += item.fumigation;
      charges.discount += item.discount;
      charges.documentCharges += item.documentCharges;
    });
  }
  return charges;
}
