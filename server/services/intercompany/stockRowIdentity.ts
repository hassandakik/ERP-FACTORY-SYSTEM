import { stockMatchingMessages as messages } from "./stockMatchingMessages";
import { StockMappingError } from "./VerifiedStockAssignment";
export type StockAliasIdentity = {
  companyId: number;
  stockItemId: number;
  aliasCode: string;
};

export type IncomingStockLine = {
  containerNumber: string;
  destinationCompanyId: number;
  rowNum: number;
  barcode: string;
  itemName: string;
};

export function verifiedStockRowKey(containerNumber: string, rowNum: number): string {
  if (!containerNumber.trim() || !Number.isSafeInteger(rowNum) || rowNum <= 0) {
    throw new StockMappingError(messages.rowDuplicate);
  }
  return containerNumber.trim().toLocaleUpperCase("en") + ":" + rowNum;
}
