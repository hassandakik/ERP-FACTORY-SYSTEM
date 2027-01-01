export interface StockTransferRow {
  transferId: number;
  voucherId: number;
  voucherNumber: string;
  voucherDate: string;
  notes: string | null;
  inventoryApplied: boolean | null;
  sourceLocationName: string;
  destinationLocationName: string;
  itemCount: number;
  /** How much stock the transfer moved, all its items together. */
  quantity: number;
  totalAmount: number;
  stockItemNames: string[];
  createdAt: string;
}
