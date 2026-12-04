import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { pendingSackLineSchema } from "./retailPendingSackService";
import { readSubmittedSack } from "./retailSackBatchModel";
import {
  projectSackLocationInventory,
  type SackLocationSource,
  type SackLocationResult,
} from "./retailSackLocationProjection.mjs";

import { MoneyDecimal } from "../../lib/money";

const id = z.coerce.number().int().positive().max(2147483647);
const label = z.string().trim().min(1).max(240).optional();
export const sackLocationQuerySchema = z.strictObject({
  companyId: id.optional(),
  sackId: id.optional(),
  sackIds: z
    .preprocess(
      (v) => (typeof v === "string" ? v.split(",") : v),
      z.array(id).min(1).max(200),
    )
    .optional(),
  supplierId: id.optional(),
  locationId: id.optional(),
  sackReference: z.string().trim().min(1).max(191).optional(),
  status: z
    .enum([
      "remaining",
      "all",
      "receiving",
      "available",
      "sold",
      "discarded",
      "in_transit",
    ])
    .default("remaining"),
  search: label,
  category: label,
  brand: label,
  size: label,
  color: label,
  offset: z.coerce.number().int().min(0).max(2147483647).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const historyMeta = z
  .object({
    sackCode: z.string().min(1).optional(),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    contents: z.array(pendingSackLineSchema).max(50000),
  })
  .passthrough();

export function asSackLocationSource(
  sackId: number,
  metadata: unknown,
): SackLocationSource {
  const sack = readSubmittedSack(sackId, metadata);
  const history = historyMeta.parse(metadata);
  return {
    sackId,
    sackReference: sack.sackReference,
    sackCode: history.sackCode ?? `SACK-ID-${sackId}`,
    supplierId: sack.supplierId,
    receivedDate: history.invoiceDate,
    version: sack.version,
    locationId: sack.locationId,
    allocation: sack.allocation,
    contents: history.contents,
    batches: sack.batches,
  };
}

function addSummary(
  total: SackLocationResult["summary"],
  part: SackLocationResult["summary"],
) {
  for (const k of [
    "receivingQuantity",
    "availableQuantity",
    "soldQuantity",
    "discardedQuantity",
    "inTransitQuantity",
    "remainingQuantity",
  ] as const) {
    total[k] += part[k];
    if (!Number.isSafeInteger(total[k]))
      throw Error("Inventory quantity exceeds supported precision");
  }
  for (const k of [
    "receivingValue",
    "availableValue",
    "soldValue",
    "discardedValue",
    "inTransitValue",
    "remainingValue",
  ] as const)
    total[k] = new MoneyDecimal(total[k]).plus(part[k]).toFixed(6);
}

/** Read exact quantities by source sack and current range location. Legacy
 * supplier receipt matching is deliberately a separate catalog view. */
export async function readSackLocationInventory(
  companyId: number,
  raw: unknown,
  options: { exportAll?: boolean } = {},
) {
  const filters = sackLocationQuerySchema.parse(raw);
  if (filters.companyId !== undefined && filters.companyId !== companyId)
    throw Error("Active company changed; reopen Location Inventory");
  return db.transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, companyId);
      const [company] = await tx
        .select({ id: companies.id, name: companies.name })
        .from(companies)
        .where(
          and(
            eq(companies.id, companyId),
            eq(companies.companyType, "retail"),
            eq(companies.active, true),
          ),
        )
        .limit(1);
      if (!company) throw Error("Active Retail company required");
      if (filters.locationId) {
        const [location] = await tx
          .select({ id: locations.id })
          .from(locations)
          .where(
            and(
              eq(locations.companyId, companyId),
              eq(locations.id, filters.locationId),
            ),
          )
          .limit(1);
        if (!location) throw Error("Location does not belong to this company");
      }
      if (filters.supplierId) {
        const [supplier] = await tx
          .select({ id: companyScopedSuppliers.id })
          .from(companyScopedSuppliers)
          .where(
            and(
              eq(companyScopedSuppliers.companyId, companyId),
              eq(companyScopedSuppliers.id, filters.supplierId),
            ),
          )
          .limit(1);
        if (!supplier) throw Error("Supplier does not belong to this company");
      }
      const conditions = [
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "pending_sack"),
        sql`${retailStockOperations.metadata}->>'status'='submitted'`,
      ];
      if (filters.sackId)
        conditions.push(eq(retailStockOperations.id, filters.sackId));
      if (filters.sackIds)
        conditions.push(inArray(retailStockOperations.id, filters.sackIds));
      if (filters.supplierId)
        conditions.push(
          sql`${retailStockOperations.metadata}->>'supplierId'=${String(filters.supplierId)}`,
        );
      if (filters.sackReference)
        conditions.push(sql`(lower(trim(${retailStockOperations.metadata}->>'sackReference'))=lower(${filters.sackReference})
   OR lower(trim(COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)))=lower(${filters.sackReference}))`);
      // Narrow the source set by actual current/last range location, not by the
      // original receiving location. Invalid or empty range arrays are still
      // included for validation, never silently treated as zero stock.
      if (filters.locationId)
        conditions.push(sql`(CASE WHEN jsonb_typeof(${retailStockOperations.metadata}->'batches')='array'
    THEN jsonb_array_length(${retailStockOperations.metadata}->'batches')=0 OR
      (${retailStockOperations.metadata}->'batches') @> jsonb_build_array(jsonb_build_object('locationId',${filters.locationId}::integer))
    ELSE TRUE END)`);
      // The projection orders rows by descending sack ID. Source pages do not overlap, so
      // totals and facets can be accumulated while only the requested rows are retained.
      const result = projectSackLocationInventory([], filters);
      const facets = {
        category: new Set<string>(),
        brand: new Set<string>(),
        size: new Set<string>(),
        color: new Set<string>(),
      };
      const start = options.exportAll ? 0 : filters.offset;
      const end = options.exportAll ? Infinity : start + filters.limit;
      const pageSize = 50;
      let before: number | undefined;
      while (true) {
        const records = await tx
          .select({
            id: retailStockOperations.id,
            metadata: retailStockOperations.metadata,
          })
          .from(retailStockOperations)
          .where(
            and(
              ...conditions,
              before === undefined
                ? undefined
                : lt(retailStockOperations.id, before),
            ),
          )
          .orderBy(desc(retailStockOperations.id))
          .limit(pageSize);
        for (const record of records) {
          const part = projectSackLocationInventory(
            [asSackLocationSource(record.id, record.metadata)],
            { ...filters, offset: 0, limit: Number.MAX_SAFE_INTEGER },
          );
          const prior = result.total;
          for (const row of part.rows.slice(
            Math.max(0, start - prior),
            Math.max(0, end - prior),
          ))
            result.rows.push(row);
          result.total += part.total;
          for (const field of Object.keys(facets) as (keyof typeof facets)[])
            for (const value of part.facets[field]) facets[field].add(value);
          addSummary(result.summary, part.summary);
        }
        if (records.length < pageSize) break;
        before = records[records.length - 1].id;
      }
      for (const field of Object.keys(facets) as (keyof typeof facets)[])
        result.facets[field] = [...facets[field]].sort((a, b) =>
          a.localeCompare(b),
        );
      result.nextOffset = end < result.total ? end : null;

      let exportScope:
        | {
            companyName: string;
            locations: Map<number, string>;
            suppliers: Map<number, string>;
          }
        | undefined;
      if (options.exportAll) {
        // Include archived labels for historical stock. Tenant predicates constrain every lookup.
        const placeIds = new Set<number>(),
          partyIds = new Set<number>();
        for (const row of result.rows) {
          placeIds.add(row.originalLocationId);
          placeIds.add(row.locationId);
          partyIds.add(row.supplierId);
        }
        const places = await tx
          .select({ id: locations.id, name: locations.name })
          .from(locations)
          .where(
            and(
              eq(locations.companyId, companyId),
              sql`${locations.id} IN (SELECT value::integer FROM jsonb_array_elements_text(${JSON.stringify([...placeIds])}::jsonb))`,
            ),
          );
        const parties = await tx
          .select({
            id: companyScopedSuppliers.id,
            name: companyScopedSuppliers.legalName,
          })
          .from(companyScopedSuppliers)
          .where(
            and(
              eq(companyScopedSuppliers.companyId, companyId),
              sql`${companyScopedSuppliers.id} IN (SELECT value::integer FROM jsonb_array_elements_text(${JSON.stringify([...partyIds])}::jsonb))`,
            ),
          );
        exportScope = {
          companyName: company.name,
          locations: new Map(places.map((r) => [r.id, r.name])),
          suppliers: new Map(parties.map((r) => [r.id, r.name])),
        };
      }
      return {
        ...result,
        source: "sack-batches" as const,
        legacyStockIncluded: false,
        asOf: new Date().toISOString(),
        exportScope,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export const sackInventoryOptionsSchema = z.strictObject({
  companyId: id.optional(),
  search: z.string().trim().max(191).optional(),
  offset: z.coerce.number().int().min(0).max(500000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export async function listSackInventoryOptions(
  companyId: number,
  raw: unknown,
) {
  const input = sackInventoryOptionsSchema.parse(raw);
  if (input.companyId !== undefined && input.companyId !== companyId)
    throw Error("Active company changed; reopen Location Inventory");
  const filters = [
    eq(retailStockOperations.companyId, companyId),
    eq(retailStockOperations.operationType, "pending_sack"),
    sql`${retailStockOperations.metadata}->>'status'='submitted'`,
  ];
  if (input.search)
    filters.push(sql`(strpos(lower(COALESCE(${retailStockOperations.metadata}->>'sackReference','')),lower(${input.search}))>0
  OR strpos(lower(COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)),lower(${input.search}))>0)`);
  const records = await db
    .select({
      id: retailStockOperations.id,
      reference: sql<string>`${retailStockOperations.metadata}->>'sackReference'`,
      code: sql<string>`COALESCE(${retailStockOperations.metadata}->>'sackCode','SACK-ID-'||${retailStockOperations.id}::text)`,
      supplierId: sql<string>`${retailStockOperations.metadata}->>'supplierId'`,
    })
    .from(retailStockOperations)
    .where(and(...filters))
    .orderBy(desc(retailStockOperations.id))
    .limit(input.limit + 1)
    .offset(input.offset);
  return {
    rows: records
      .slice(0, input.limit)
      .map((row) => ({ ...row, supplierId: Number(row.supplierId) })),
    nextOffset:
      records.length > input.limit ? input.offset + input.limit : null,
  };
}
