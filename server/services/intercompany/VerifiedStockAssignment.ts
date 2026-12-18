// Extracted from ./destinationStockMapping.ts
import { stockMatchingMessages as messages } from "./stockMatchingMessages";

export type StockIdentity = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  uom: string;
  active: boolean;
  deletedAt: Date | null;
  stockGroupId?: number | null;
};

export type DestinationStockCreation = {
  key: string;
  companyId: number;
  sourceItemId: number;
  code: string;
  name: string;
  uom: string;
};

export type VerifiedStockAssignment = {
  key: string;
  containerNumber: string;
  rowNum: number;
  destinationCompanyId: number;
  sourceItemId: number;
  destinationItemId: number | null;
  creationKey: string | null;
  code: string;
  name: string;
  uom: string;
};

export type PropertiesStockSeed = {
  itemId: number;
  destinationItemId: number;
  code: string;
  name: string;
  uom: string;
  aliases: string[];
};

export type DestinationStockMappingPlan = {
  sourceCreations: PropertiesStockSeed[];
  assignments: VerifiedStockAssignment[];
  creations: DestinationStockCreation[];
  reusedCount: number;
};

export class StockMappingError extends Error {
  readonly status = 409;
  readonly code = "INTERCOMPANY_STOCK_MAPPING_CONFLICT";
  constructor(message: string) {
    super(message);
    this.name = "StockMappingError";
  }
}

export const normCode = (value: string) => value.trim().toLocaleLowerCase("en");
export const normName = (value: string) =>
  value
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]/gu, "");
/** Numbers in a description (weights, sizes, grades) must still agree on a code match. */
export const sizeTokens = (value: string) =>
  (
    value
      .normalize("NFKC")
      .replace(/^\s*(?:3AP|EG)[\s_.-]+/i, "")
      .match(/\d+(?:[.,]\d+)?/g) ?? []
  )
    .map((n) => String(Number(n.replace(",", "."))))
    .sort()
    .join("|");
export const normUnit = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase("en");

export function requireUsable(item: StockIdentity, label: string): StockIdentity {
  if (!item.active || item.deletedAt) throw new StockMappingError(label + ": " + messages.inactive);
  if (!item.code.trim() || item.code.length > 50 || !normName(item.name) || !normUnit(item.uom)) {
    throw new StockMappingError(label + ": " + messages.missingIdentity);
  }
  return item;
}
