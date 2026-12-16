import { and, desc, inArray, sql, type SQL } from "drizzle-orm";
import { defined } from "@shared/defined";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import {
  baleHistoryHeaderContract,
  baleHistoryHeaderFields,
  baleHistoryHeaderKinds,
  type BaleHistoryHeaderField,
} from "@shared/factoryBaleListHeaders";
import { db } from "../../db";
import type { HeaderSqlColumns } from "../../lib/columnHeaderSql";
import {
  baleListFacet,
  baleListFilteredPage,
  parseBaleListHeaderRequest,
  type BaleListHeaderRequest,
} from "./baleListHeaderSql";

/** Each field reads the text the Bales History row shows (see BalesHistoryTableBodySection). */
const columns: HeaderSqlColumns<BaleHistoryHeaderField> = {
  fields: baleHistoryHeaderFields,
  kinds: baleHistoryHeaderKinds,
  expressions: {
    reference: "h_reference",
    product: "h_product",
    article: "h_article",
    quantity: "h_quantity",
    weight: "h_weight",
    status: "h_status",
  },
};

export type BaleHistoryHeaderRequest = BaleListHeaderRequest<BaleHistoryHeaderField>;
/** Column rules and facet lists exist only for the ?page= list (Bales History); null means 400. */
export function parseBaleHistoryHeaders(query: Record<string, unknown>, paged: boolean) {
  const request = parseBaleListHeaderRequest(query, baleHistoryHeaderContract);
  return request && (paged || (!request.active && !request.facet)) ? request : null;
}

/** The toolbar-scoped bales of the company (`conditions` always holds the company predicate). */
function headerRows(conditions: SQL[]): SQL {
  const b = factoryBales;
  const p = factoryBaleProducts;
  return sql`SELECT ${b.id} AS id, ${b.createdAt} AS sort_created_at,
      COALESCE(NULLIF(${b.referenceNumber}, ''), NULLIF(${b.baleCode}, '')) AS h_reference,
      COALESCE(NULLIF(${p.name}, ''), NULLIF(${b.productName}, '')) AS h_product,
      COALESCE(NULLIF(${p.articleCode}, ''), NULLIF(${b.category}, '')) AS h_article,
      ${b.quantity}::text AS h_quantity,
      ${b.weightKg}::text AS h_weight,
      NULLIF(REPLACE(${b.status}, '_', ' '), '') AS h_status
    FROM ${b} LEFT JOIN ${p} ON ${p.id} = ${b.productId} AND ${p.companyId} = ${b.companyId}
    WHERE ${and(...conditions)}`;
}

export function baleHistoryFacet(conditions: SQL[], request: BaleHistoryHeaderRequest) {
  return baleListFacet(headerRows(conditions), columns, { ...request, facet: defined(request.facet, "facet field") });
}

/** One page of bales matching the rules, in the same newest-first order as the unfiltered list. */
async function baleHistoryFilteredPage(
  conditions: SQL[],
  request: BaleHistoryHeaderRequest,
  page: { limit: number; offset: number }
) {
  const found = await baleListFilteredPage<BaleHistoryHeaderField, { id: number }>(headerRows(conditions), columns, {
    headers: request.headers,
    fallback: sql`sort_created_at DESC, id DESC`,
    ...page,
  });
  const ids = found.rows.map((row) => Number(row.id));
  const bales = ids.length
    ? await db
        .select()
        .from(factoryBales)
        .where(and(inArray(factoryBales.id, ids), ...conditions))
        .orderBy(desc(factoryBales.id))
    : [];
  const byId = new Map(bales.map((bale) => [bale.id, bale]));
  return {
    bales: ids.map((id) => byId.get(id)).filter((bale) => bale !== undefined),
    total: found.total,
    unfilteredTotal: found.unfilteredTotal,
  };
}

/**
 * The bales of one list page and the toolbar count (null for the legacy array,
 * which reads one extra row instead). Column rules run before the count and the
 * page, so a filtered page holds the next matching bales.
 */
export async function readBaleHistoryRows(
  conditions: SQL[],
  options: { header: BaleHistoryHeaderRequest; legacy: boolean; limit: number; offset: number }
) {
  const { header, legacy, limit, offset } = options;
  if (header.active) {
    const filtered = await baleHistoryFilteredPage(conditions, header, { limit, offset });
    const extra = { unfilteredTotal: filtered.unfilteredTotal };
    return { bales: filtered.bales, total: filtered.total, extra, cacheControl: "private, no-store" };
  }
  const [bales, count] = await Promise.all([
    db
      .select()
      .from(factoryBales)
      .where(and(...conditions))
      .orderBy(desc(factoryBales.createdAt), desc(factoryBales.id))
      // One row past the page tells a legacy caller whether more exist.
      .limit(legacy ? limit + 1 : limit)
      .offset(offset),
    legacy
      ? null
      : db
          .select({ count: sql<string>`COUNT(*)::text` })
          .from(factoryBales)
          .where(and(...conditions)),
  ]);
  const total = count ? Number(count[0]?.count ?? 0) : null;
  return { bales, total, extra: {}, cacheControl: "private, max-age=60" };
}
