import type { ScannedArticleTotalsPatch } from "./incrementalTotals";
import { customerOrderBales, factoryBales } from "@shared/schema";
import { or, sql } from "drizzle-orm";

export type PickResult =
  | {
      ok: true;
      bale: typeof customerOrderBales.$inferSelect;
      line: ScannedArticleTotalsPatch["line"];
      totals: ScannedArticleTotalsPatch["totals"];
    }
  | { ok: false; httpStatus: number; body: Record<string, unknown> };

export function buildUniqueIdentifierCondition(scanTrimmed: string, scanLower: string) {
  const scanLike = `%${scanTrimmed}%`;

  // Successful scans used to pay for two preflight reads before entering the
  // transaction: one RESERVED_FOR_ORDER lookup and one product-name lookup.
  // Fold both into the locked candidate query instead. Exact reserved unique
  // identifiers still win so the user keeps the same descriptive error.
  const uniqueIdentifierCondition = or(
    sql`LOWER(${factoryBales.referenceNumber}) = ${scanLower}`,
    sql`LOWER(${factoryBales.baleCode}) = ${scanLower}`
  );
  return { uniqueIdentifierCondition, scanLike };
}

export function isInvalidLocation(parsedLocationId: number) {
  return !Number.isInteger(parsedLocationId) || parsedLocationId <= 0;
}
