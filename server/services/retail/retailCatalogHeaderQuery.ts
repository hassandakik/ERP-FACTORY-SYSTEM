import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { RetailCatalogHeaders } from "@shared/retailCatalogHeaderFilters";

export const retailCatalogProductValue = "NULLIF(BTRIM(COALESCE(b.name, 'Other / No Brand')), '')";

export function retailCatalogHeaderPredicate(
  headers: RetailCatalogHeaders,
  bind: (value: unknown) => string,
  skipProduct = false
): string | null {
  if (skipProduct) return null;
  const selection = headers.filters.product;
  const condition = headers.conditions?.product;
  const parts: string[] = [];
  if (selection) parts.push(selectionPredicate(selection, bind));
  if (condition) {
    const value = bind(condition.value.toLowerCase());
    parts.push(
      condition.operator === "equals"
        ? `LOWER(${retailCatalogProductValue}) = ${value}`
        : `POSITION(${value} IN LOWER(${retailCatalogProductValue})) > 0`
    );
  }
  return parts.length ? parts.join(" AND ") : null;
}

function selectionPredicate(selection: HeaderSelection, bind: (value: unknown) => string): string {
  const strings = selection.values.filter((value): value is string => value !== null);
  const exact = strings.length ? `${retailCatalogProductValue} IN (${strings.map(bind).join(", ")})` : "FALSE";
  const selected = selection.values.includes(null) ? `(${exact} OR ${retailCatalogProductValue} IS NULL)` : exact;
  return selection.mode === "exclude" ? `NOT (${selected})` : selected;
}

export function retailCatalogHeaderOrder(headers: RetailCatalogHeaders, fallback: string): string {
  if (!headers.sort) return fallback;
  const direction = headers.sort.direction === "desc" ? "DESC" : "ASC";
  return `LOWER(${retailCatalogProductValue}) ${direction} NULLS LAST, p.id ASC`;
}
