import type { StockTransferFormData } from "../stocktransferform/types";

export const emptyTransferLine = (): StockTransferFormData["entries"][number] => ({
  sourceLocationId: 0,
  sourceLocationName: "",
  stockItemId: 0,
  stockItemCode: "",
  stockItemName: "",
  quantity: "",
  rate: "",
});

/** The form after a new transfer was saved. */
export const newTransferValues = () => ({
  voucherDate: new Date(),
  destinationLocationId: 0,
  entries: [emptyTransferLine()],
  notes: "",
});
