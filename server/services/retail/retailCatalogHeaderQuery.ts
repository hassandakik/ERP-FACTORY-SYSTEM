import type { HeaderSelection } from "@shared/columnHeaderFilters";
import { parseHeaderOperand } from "@shared/columnHeaderConditions";
import {
  retailCatalogHeaderKinds,
  type RetailCatalogHeaderField,
  type RetailCatalogHeaders,
} from "@shared/retailCatalogHeaderFilters";
import { buildCatalogVariantPredicate, type CatalogQuery } from "../retail-fashion/retailCatalogFilters";
import { defined } from "@shared/defined";

export function retailCatalogHeaderExpression(
  field: RetailCatalogHeaderField,
  query: CatalogQuery,
  bind: (value: unknown) => string
): string {
  if (field === "product") return "NULLIF(BTRIM(COALESCE(b.name, 'Other / No Brand')), '')";
  const variants = buildCatalogVariantPredicate(query, bind);
  if (field === "minSellingPrice" || field === "maxSellingPrice") {
    const aggregate = field === "minSellingPrice" ? "MIN" : "MAX";
    return `(SELECT ${aggregate}(COALESCE(match_variant.selling_price, 0)) FROM retail_product_variants match_variant WHERE ${variants})`;
  }
  if (field === "variants") return `(SELECT COUNT(*) FROM retail_product_variants match_variant WHERE ${variants})`;
  if (field === "units") {
    const location = query.locationId
      ? `AND header_inventory.location_id = ${bind(query.locationId)}`
      : query.allowedLocationIds != null
        ? `AND header_inventory.location_id = ANY(${bind(query.allowedLocationIds)}::int[])`
        : "";
    return `(SELECT COALESCE(SUM((SELECT COALESCE(SUM(header_inventory.quantity), 0) FROM retail_variant_inventory header_inventory WHERE header_inventory.company_id = match_variant.company_id AND header_inventory.variant_id = match_variant.id ${location})), 0) FROM retail_product_variants match_variant WHERE ${variants})`;
  }
  const location = query.locationId
    ? `AND header_location_inventory.location_id = ${bind(query.locationId)}`
    : query.allowedLocationIds != null
      ? `AND header_location_inventory.location_id = ANY(${bind(query.allowedLocationIds)}::int[])`
      : "";
  return `(SELECT NULLIF(STRING_AGG(DISTINCT header_location.name, ' · ' ORDER BY header_location.name), '') FROM retail_product_variants match_variant JOIN retail_variant_inventory header_location_inventory ON header_location_inventory.company_id = match_variant.company_id AND header_location_inventory.variant_id = match_variant.id AND header_location_inventory.quantity > 0 ${location} JOIN locations header_location ON header_location.company_id = header_location_inventory.company_id AND header_location.id = header_location_inventory.location_id WHERE ${variants})`;
}

function selectionPredicate(expression: string, selection: HeaderSelection, bind: (value: unknown) => string): string {
  const strings = selection.values.filter((value): value is string => value !== null);
  const exact = strings.length
    ? `COALESCE((${expression})::text IN (${strings.map(bind).join(", ")}), FALSE)`
    : "FALSE";
  const selected = selection.values.includes(null) ? `(${exact} OR (${expression}) IS NULL)` : exact;
  return selection.mode === "exclude" ? `NOT COALESCE(${selected}, FALSE)` : selected;
}

const activeFields = (headers: RetailCatalogHeaders): RetailCatalogHeaderField[] =>
  [...new Set([...Object.keys(headers.filters), ...Object.keys(headers.conditions ?? {})])].filter(
    (field): field is RetailCatalogHeaderField => field in retailCatalogHeaderKinds
  );

export function retailCatalogHeaderPredicate(
  headers: RetailCatalogHeaders,
  query: CatalogQuery,
  bind: (value: unknown) => string,
  skip?: RetailCatalogHeaderField
): string | null {
  const parts: string[] = [];
  for (const field of activeFields(headers)) {
    if (field === skip) continue;
    const expression = retailCatalogHeaderExpression(field, query, bind);
    const selection = headers.filters[field];
    const condition = headers.conditions?.[field];
    if (selection) parts.push(selectionPredicate(expression, selection, bind));
    if (!condition) continue;
    if (retailCatalogHeaderKinds[field] === "text") {
      const value = bind(condition.value.toLowerCase());
      parts.push(
        condition.operator === "equals"
          ? `LOWER(${expression}) = ${value}`
          : `POSITION(${value} IN LOWER(${expression})) > 0`
      );
    } else {
      const low = bind(parseHeaderOperand("number", condition.value));
      if (condition.operator === "equals") parts.push(`${expression} = ${low}`);
      if (condition.operator === "gte") parts.push(`${expression} >= ${low}`);
      if (condition.operator === "lte") parts.push(`${expression} <= ${low}`);
      if (condition.operator === "gt") parts.push(`${expression} > ${low}`);
      if (condition.operator === "lt") parts.push(`${expression} < ${low}`);
      if (condition.operator === "between")
        parts.push(
          `${expression} BETWEEN ${low} AND ${bind(parseHeaderOperand("number", defined(condition.end, "between filter end")))}`
        );
    }
  }
  return parts.length ? parts.join(" AND ") : null;
}

export function retailCatalogHeaderOrder(
  headers: RetailCatalogHeaders,
  query: CatalogQuery,
  bind: (value: unknown) => string,
  fallback: string
): string {
  if (!headers.sort) return fallback;
  const expression = retailCatalogHeaderExpression(headers.sort.field, query, bind);
  const direction = headers.sort.direction === "desc" ? "DESC" : "ASC";
  return `${retailCatalogHeaderKinds[headers.sort.field] === "text" ? `LOWER(${expression})` : expression} ${direction} NULLS LAST, p.id ASC`;
}
