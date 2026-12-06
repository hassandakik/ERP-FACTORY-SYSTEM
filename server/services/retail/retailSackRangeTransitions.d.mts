export interface RetailSackRange {
  sackId: number;
  rowNumber: number;
  variantId: number;
  locationId: number;
  offset: number;
  quantity: number;
  status: "receiving" | "available" | "sold" | "discarded" | "in_transit";
  saleItemId?: number;
}
type BaseCommand = {
  variantId: number;
  locationId: number;
  quantity: number;
  sackId?: number;
  rowNumber?: number;
};
export type RetailSackMovement = BaseCommand & (
  | { type: "offload" | "transfer"; toLocationId: number }
  | { type: "sale" | "return"; saleItemId: number }
  | { type: "discard" }
);
export function transitionRetailSackRanges<T extends RetailSackRange>(
  ranges: readonly T[],
  command: RetailSackMovement
): { ranges: RetailSackRange[]; moved: RetailSackRange[] };
