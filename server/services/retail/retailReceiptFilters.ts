/** Receipt-date filters describe provenance, never historical inventory balances. */
export interface RetailReceiptFilters {
  receivedFrom?: string;
  receivedTo?: string;
  sack?: string;
}

function dateFilter(value: unknown): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invalid receipt date");
  }
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid receipt date");
  }
  return value;
}

export function parseRetailReceiptFilters(query: Record<string, unknown>): RetailReceiptFilters {
  const receivedFrom = dateFilter(query.receivedFrom);
  const receivedTo = dateFilter(query.receivedTo);
  if (receivedFrom && receivedTo && receivedFrom > receivedTo) throw new Error("Receipt date range is reversed");
  if (query.sack !== undefined && (typeof query.sack !== "string" || query.sack.length > 100)) {
    throw new Error("Invalid sack reference");
  }
  const sack = typeof query.sack === "string" ? query.sack.trim() || undefined : undefined;
  return { receivedFrom, receivedTo, sack };
}

export function hasRetailReceiptFilters(filters: RetailReceiptFilters): boolean {
  return Boolean(filters.receivedFrom || filters.receivedTo || filters.sack);
}

/** Match one receipt movement for the exact variant, including tenant ownership.
 * A transfer may move current stock elsewhere; receipt origin remains unchanged.
 * Values are bound as parameters by the caller, never concatenated into SQL. */
export function retailReceiptVariantPredicate(filters: RetailReceiptFilters, add: (value: unknown) => string): string {
  const terms = [
    "receipt_movement.company_id = match_variant.company_id",
    "receipt_movement.variant_id = match_variant.id",
    "receipt_movement.reference_type = 'supplier_purchase'",
    "receipt_movement.movement_type = 'receive'",
    "receipt_movement.quantity_delta > 0",
    "receipt_op.operation_type = 'supplier_purchase'",
  ];
  if (filters.receivedFrom) terms.push(`receipt_op.metadata->>'invoiceDate' >= ${add(filters.receivedFrom)}`);
  if (filters.receivedTo) terms.push(`receipt_op.metadata->>'invoiceDate' <= ${add(filters.receivedTo)}`);
  if (filters.sack) {
    const ref = add(filters.sack.toLowerCase());
    terms.push(`(lower(receipt_op.metadata->>'sackCode') = ${ref} OR lower(receipt_op.metadata->>'sackReference') = ${ref})`);
  }
  return `EXISTS (
    SELECT 1 FROM retail_stock_movements receipt_movement
    JOIN retail_stock_operations receipt_op
      ON receipt_op.company_id = receipt_movement.company_id
      AND receipt_op.id::text = receipt_movement.reference_id
    WHERE ${terms.join(" AND ")}
  )`;
}
