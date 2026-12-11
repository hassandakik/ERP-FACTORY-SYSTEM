import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { pendingSackLineSchema } from "./retail-sack-custody/retailPendingSackService";
import { readOffloadSource } from "./retail-sack-custody/retailSackOffloadSource";
import { sackOffloadEnabled, sackOffloadResultSchema } from "./offloadSubmittedSack";
import { summarizeSackOffload } from "./retail-sack-custody/retailSackOffloadPlan.mjs";

const id = z.coerce.number().int().positive().max(2147483647);
const previewQuery = z.strictObject({
  companyId: id,
  sackIds: z
    .string()
    .regex(/^\d+(?:,\d+){0,49}$/)
    .max(550),
});
const historyQuery = z.strictObject({
  companyId: id,
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(500000).default(0),
});
function companyMatch(companyId: number, requested: number) {
  if (companyId !== requested) throw Error("Active company changed; reopen sack offload");
}

/** Read whole selected sacks, independently of any Location Inventory filters. */
export async function previewSackOffload(companyId: number, raw: unknown) {
  const input = previewQuery.parse(raw);
  companyMatch(companyId, input.companyId);
  const ids = input.sackIds.split(",").map((n) => id.parse(n));
  if (new Set(ids).size !== ids.length) throw Error("Duplicate sack selection");
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    const [company] = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, companyId), eq(companies.companyType, "retail"), eq(companies.active, true)))
      .limit(1);
    if (!company) throw Error("Active Retail company required");
    const records = await tx
      .select({ id: retailStockOperations.id, metadata: retailStockOperations.metadata })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "pending_sack"),
          inArray(retailStockOperations.id, ids)
        )
      );
    if (records.length !== ids.length) throw Error("One or more submitted sacks were not found");
    let rows = 0;
    const sacks = records
      .sort((a, b) => a.id - b.id)
      .map((record) => {
        const source = readOffloadSource(record.id, record.metadata);
        const summary = summarizeSackOffload(record.id, source);
        const contents = z.array(pendingSackLineSchema).parse(record.metadata.contents);
        const items = new Map(contents.map((line) => [line.rowNumber, line]));
        rows += summary.variants.length;
        if (rows > 50000) throw Error("Too many receiving rows; select fewer sacks");
        return {
          sackId: record.id,
          sackReference: source.sackReference,
          version: source.version,
          sourceLocationId: source.locationId,
          originalQuantity: source.quantity,
          originalValue: source.baseTotal,
          ...summary,
          variants: summary.variants.map((v) => {
            const item = items.get(v.rowNumber);
            if (!item) throw Error("Missing original sack item");
            return { ...v, name: item.name, category: item.category, color: item.color, size: item.size };
          }),
        };
      });
    const activeLocations = await tx
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(and(eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt)))
      .orderBy(locations.name);
    // A single destination is valid for every selected source. Once a sack
    // has been partially offloaded, its pinned destination must be reused.
    const destinations = activeLocations.filter((l) =>
      sacks.every(
        (s) => l.id !== s.sourceLocationId && (s.destinationLocationId === null || s.destinationLocationId === l.id)
      )
    );
    return { sacks, destinations, offloadAvailable: sackOffloadEnabled() };
  });
}

export async function listSackOffloadHistory(companyId: number, sackId: number, raw: unknown) {
  const input = historyQuery.parse(raw);
  companyMatch(companyId, input.companyId);
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    const [sack] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.id, sackId),
          eq(retailStockOperations.operationType, "pending_sack"),
          sql`${retailStockOperations.metadata}->>'status'='submitted'`
        )
      )
      .limit(1);
    if (!sack) throw Error("Submitted sack not found");
    const rows = await tx
      .select({
        id: retailStockOperations.id,
        createdAt: retailStockOperations.createdAt,
        createdBy: retailStockOperations.createdBy,
        metadata: sql<Record<string, unknown>>`${retailStockOperations.metadata} - 'movedRanges' - 'transfers'`,
      })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "sack_offload"),
          eq(retailStockOperations.referenceId, String(sackId))
        )
      )
      .orderBy(desc(retailStockOperations.id))
      .limit(input.limit + 1)
      .offset(input.offset);
    return {
      rows: rows.slice(0, input.limit).map((r) => ({
        ...sackOffloadResultSchema.parse(r.metadata),
        operationId: r.id,
        createdAt: r.createdAt,
        createdBy: r.createdBy,
      })),
      nextOffset: rows.length > input.limit ? input.offset + input.limit : null,
    };
  });
}
