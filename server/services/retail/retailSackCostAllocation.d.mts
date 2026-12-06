export interface RetailSackCostLine {
  rowNumber: number;
  quantity: number;
  unitCostFloor: string;
  higherCostQuantity: number;
  totalCost: string;
}
export interface RetailSackCostAllocation {
  totalCost: string;
  quantity: number;
  unitCostFloor: string;
  lines: RetailSackCostLine[];
}
export function allocateRetailSackCost(
  totalCost: string,
  lines: ReadonlyArray<{ rowNumber: number; quantity: number }>
): RetailSackCostAllocation;
export function retailSackRangeCost(
  line: Omit<RetailSackCostLine, "rowNumber">,
  offset: number,
  quantity: number
): string;
