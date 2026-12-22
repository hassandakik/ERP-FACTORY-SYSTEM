import type { ParsedQs } from "qs";
import type { Request } from "express";
import { retailStockCountHistoryContract } from "@shared/retailStockCountHistoryHeaders";

export function parseHistoryFilters(
  locationId: number | undefined,
  scope: { role: string; locations: number[] | null },
  req: Request
) {
  return {
    locationId,
    allowedLocationIds: scope.locations,
    status: typeof req.query.status === "string" && req.query.status ? req.query.status : undefined,
    from: typeof req.query.from === "string" && req.query.from ? new Date(req.query.from) : undefined,
    to: typeof req.query.to === "string" && req.query.to ? new Date(req.query.to) : undefined,
  };
}

export function invalidFacet(facetField: string | ParsedQs | (string | ParsedQs)[], req: Request) {
  return (
    !retailStockCountHistoryContract.isField(facetField) ||
    typeof req.query.headerSearch !== "string" ||
    !/^\d+$/.test(String(req.query.headerOffset ?? "0"))
  );
}
