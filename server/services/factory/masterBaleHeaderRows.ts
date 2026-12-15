import Decimal from "decimal.js";
import { and, sql, type SQL } from "drizzle-orm";
import { factoryBaleProducts, factoryMasterBales, factoryRefSacs, locations } from "@shared/schema";
import {
  masterBaleHeaderContract,
  masterBaleHeaderFields,
  masterBaleHeaderKinds,
  type MasterBaleHeaderField,
} from "@shared/factoryBaleListHeaders";
import type { MasterBaleListFilters, MasterBalePage, MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import type { HeaderSqlColumns } from "../../lib/columnHeaderSql";
import type { ActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import {
  baleListFacet,
  baleListFilteredPage,
  parseBaleListHeaderRequest,
  type BaleListHeaderRequest,
} from "./baleListHeaderSql";
import { masterBaleListTerms } from "./masterBaleManagement";

const PAGE_SIZE = 50;

/** Each field reads the text the Master Bales row shows (see FactoryMasterBales). */
const columns: HeaderSqlColumns<MasterBaleHeaderField> = {
  fields: masterBaleHeaderFields,
  kinds: masterBaleHeaderKinds,
  expressions: {
    reference: "h_reference",
    product: "h_product",
    location: "h_location",
    date: '"businessDate"',
    original: '"originalWeightKg"',
    allocated: '"allocatedWeightKg"',
    remaining: '"remainingWeightKg"',
    sacks: "h_sacks",
    status: "h_status",
    notes: "h_notes",
  },
};

export type MasterBaleHeaderRequest = BaleListHeaderRequest<MasterBaleHeaderField>;
export const parseMasterBaleHeaders = (query: Record<string, unknown>) =>
  parseBaleListHeaderRequest(query, masterBaleHeaderContract);

/** One row per master bale of the company/assigned location and toolbar, with live (unvoided) sack totals. */
function headerRows(terms: SQL[]): SQL {
  const m = factoryMasterBales;
  const p = factoryBaleProducts;
  const l = locations;
  const s = factoryRefSacs;
  const allocated = sql`ROUND(COALESCE(SUM(${s.weightKg}), 0), 3)`;
  const remaining = sql`ROUND(${m.originalWeightKg} - COALESCE(SUM(${s.weightKg}), 0), 3)`;
  return sql`SELECT ${m.id} AS id, ${m.referenceNumber} AS "referenceNumber", ${m.productId} AS "productId",
      ${p.name} AS "productName", ${p.code} AS "productCode", ${m.locationId} AS "locationId",
      ${l.name} AS "locationName", ${m.originalWeightKg}::text AS "originalWeightKg",
      ${allocated}::text AS "allocatedWeightKg", ${remaining}::text AS "remainingWeightKg",
      COUNT(${s.id})::int AS "sackCount", ${m.businessDate}::text AS "businessDate", ${m.notes} AS notes,
      NULLIF(${m.referenceNumber}, '') AS h_reference,
      NULLIF(CONCAT_WS(' — ', NULLIF(${p.name}, ''), NULLIF(${p.code}, '')), '') AS h_product,
      NULLIF(${l.name}, '') AS h_location,
      COUNT(${s.id})::text AS h_sacks,
      CASE WHEN ${remaining} = 0 THEN 'Fully allocated'
           WHEN ${allocated} > 0 THEN 'In progress' ELSE 'Available' END AS h_status,
      NULLIF(BTRIM(COALESCE(${m.notes}, '')), '') AS h_notes
    FROM ${m}
    INNER JOIN ${p} ON ${p.id} = ${m.productId} AND ${p.companyId} = ${m.companyId}
    INNER JOIN ${l} ON ${l.id} = ${m.locationId} AND ${l.companyId} = ${m.companyId}
    LEFT JOIN ${s} ON ${s.masterBaleId} = ${m.id} AND ${s.companyId} = ${m.companyId} AND ${s.voidedAt} IS NULL
    WHERE ${and(...terms)}
    GROUP BY ${m.id}, ${p.id}, ${l.id}`;
}

export function listMasterBaleFacet(
  ctx: ActiveCompanyPermissionContext,
  filters: MasterBaleListFilters,
  request: MasterBaleHeaderRequest,
  facet: NonNullable<MasterBaleHeaderRequest["facet"]>
) {
  return baleListFacet(headerRows(masterBaleListTerms(ctx, filters)), columns, { ...request, facet });
}

/** A page of master bales matching the rules, newest business date first like the unfiltered list. */
export async function listFilteredMasterBales(
  ctx: ActiveCompanyPermissionContext,
  filters: MasterBaleListFilters,
  request: MasterBaleHeaderRequest
): Promise<MasterBalePage> {
  const page = filters.page ?? 1;
  const found = await baleListFilteredPage<MasterBaleHeaderField, MasterBaleRow>(
    headerRows(masterBaleListTerms(ctx, filters)),
    columns,
    {
      headers: request.headers,
      fallback: sql`"businessDate"::date DESC, id DESC`,
      limit: PAGE_SIZE + 1,
      offset: (page - 1) * PAGE_SIZE,
    }
  );
  return {
    page,
    hasMore: found.rows.length > PAGE_SIZE,
    matchingRows: found.total,
    totalRows: found.unfilteredTotal,
    rows: found.rows.slice(0, PAGE_SIZE).map((row) => ({
      id: Number(row.id),
      referenceNumber: row.referenceNumber,
      productId: Number(row.productId),
      productName: row.productName,
      productCode: row.productCode,
      locationId: Number(row.locationId),
      locationName: row.locationName,
      originalWeightKg: row.originalWeightKg,
      allocatedWeightKg: new Decimal(row.allocatedWeightKg).toFixed(3),
      remainingWeightKg: new Decimal(row.remainingWeightKg).toFixed(3),
      sackCount: Number(row.sackCount),
      businessDate: row.businessDate,
      notes: row.notes ?? null,
    })),
  };
}
