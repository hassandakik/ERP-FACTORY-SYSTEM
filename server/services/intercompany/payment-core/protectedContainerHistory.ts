import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest } from "./cutoverAuditCore";

type Fingerprint = { count: number; digest: string };
type ProtectedHistory = {
  companyId: number;
  containers: Fingerprint;
  purchaseOrders: Fingerprint;
  lines: Fingerprint;
  offloads: Fingerprint;
  sales: Fingerprint;
};

function validatedIds(ids: readonly number[]) {
  if (!ids.length || new Set(ids).size !== ids.length ||
      ids.some(id => !Number.isSafeInteger(id) || id <= 0 || id > 2147483647)) {
    throw new Error("Invalid protected OTW scope");
  }
  return [...ids].sort((a, b) => a - b);
}

/** Fingerprint all original rows outside the explicitly selected OTW set.
 * Row hashes are computed in PostgreSQL; large historical tables are not
 * returned to the web process. The comparison is transaction-local.
 */
export async function captureProtectedContainerHistory(
  tx: DbTransaction, companyIds: readonly number[], selectedOtwIds: readonly number[]
): Promise<ProtectedHistory[]> {
  const selected = sql.join(validatedIds(selectedOtwIds).map(id => sql`${id}`), sql`, `);
  const rowIdentifiers = {
    c: sql.identifier("c"),
    p: sql.identifier("p"),
    l: sql.identifier("l"),
    o: sql.identifier("o"),
    s: sql.identifier("s"),
  };
  const fingerprint = (alias: keyof typeof rowIdentifiers) => {
    const row = rowIdentifiers[alias];
    return sql`jsonb_build_object('count', count(*)::int, 'digest',
      encode(sha256(convert_to(coalesce(string_agg(
        encode(sha256(convert_to(to_jsonb(${row})::text, 'UTF8')), 'hex'),
        '' ORDER BY ${row}.id), ''), 'UTF8')), 'hex'))`;
  };
  const history: ProtectedHistory[] = [];
  for (const companyId of validatedIds(companyIds)) {
    await assertTransactionCompanyScope(tx, companyId);
    const result = await tx.execute<{
      containers: Fingerprint; purchase_orders: Fingerprint; lines: Fingerprint;
      offloads: Fingerprint; sales: Fingerprint;
    }>(sql`
      SELECT
        (SELECT ${fingerprint("c")} FROM containers c
          WHERE c.company_id = ${companyId} AND c.id NOT IN (${selected})) AS containers,
        (SELECT ${fingerprint("p")} FROM purchase_orders p
          WHERE p.company_id = ${companyId} AND p.container_id NOT IN (${selected})) AS purchase_orders,
        (SELECT ${fingerprint("l")} FROM po_line_items l JOIN purchase_orders p ON p.id = l.po_id
          WHERE p.company_id = ${companyId} AND p.container_id NOT IN (${selected})) AS lines,
        (SELECT ${fingerprint("o")} FROM container_offloads o JOIN containers c ON c.id = o.container_id
          WHERE c.company_id = ${companyId} AND c.id NOT IN (${selected})) AS offloads,
        (SELECT ${fingerprint("s")} FROM container_sales s JOIN containers c ON c.id = s.container_id
          WHERE c.company_id = ${companyId} AND c.id NOT IN (${selected})) AS sales
    `);
    const row = result.rows[0];
    if (!row) throw new Error("Missing protected container history");
    for (const value of [row.containers, row.purchase_orders, row.lines, row.offloads, row.sales]) {
      if (!value || !Number.isSafeInteger(value.count) || value.count < 0 || !/^[a-f0-9]{64}$/.test(value.digest)) {
        throw new Error("Invalid protected container history fingerprint");
      }
    }
    history.push({ companyId, containers: row.containers, purchaseOrders: row.purchase_orders,
      lines: row.lines, offloads: row.offloads, sales: row.sales });
  }
  return history;
}

export function assertProtectedContainerHistory(before: ProtectedHistory[], after: ProtectedHistory[]) {
  if (auditDigest(before) !== auditDigest(after)) {
    throw new Error("Excluded container or original PO/receipt/sale history changed; entire OTW cutover must roll back");
  }
  return { digest: auditDigest(before), companies: before.length,
    containers: before.reduce((n, c) => n + c.containers.count, 0),
    purchaseOrders: before.reduce((n, c) => n + c.purchaseOrders.count, 0),
    lines: before.reduce((n, c) => n + c.lines.count, 0), unchanged: true as const };
}
