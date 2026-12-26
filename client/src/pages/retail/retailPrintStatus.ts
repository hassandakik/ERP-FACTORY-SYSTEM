import { retailText } from "@/i18n/catalog/retail";
export function printLabel(
  ready: boolean,
  busy: boolean,
  printing: boolean,
  receiptMode: boolean,
  totalLabels: number
) {
  return ready
    ? retailText("retail.printNow")
    : busy || printing
      ? "Preparing…"
      : receiptMode
        ? totalLabels
          ? retailText("retail.printNextBatch", { totalLabels })
          : retailText("retail.selectLabels")
        : retailText("retail.printLabels", { totalLabels });
}

export function isPrintDisabled(
  ready: boolean,
  printing: boolean,
  totalLabels: number,
  receiptMode: boolean,
  selectedPending: number
) {
  return !ready && (printing || !totalLabels || (receiptMode && !selectedPending));
}
