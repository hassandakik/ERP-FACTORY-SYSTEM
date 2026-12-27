import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { factoryDispatchReleaseReadinessTx } from "../dispatchReleaseReadiness";
import { auditFactoryDispatchInvoiceTx } from "../dispatch-invoice-integrity/dispatchInvoiceIntegrity";
import type { FactoryAccessState } from "../../../lib/factoryAccessControl";

interface LoadReleaseReadinessInput {
  orderId: number;
  access: FactoryAccessState;
}

export function loadReleaseReadiness({ orderId, access }: LoadReleaseReadinessInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    const [original] = resultRows(
      await tx.execute(sql`
            SELECT id FROM customer_orders WHERE id=${orderId}
              AND company_id=${access.companyId} LIMIT 1
          `)
    );
    if (!original) return null;
    const reconciliation = await factoryDispatchReleaseReadinessTx(tx, "RECONCILIATION");
    const invoice = await factoryDispatchReleaseReadinessTx(tx, "FINAL_INVOICE");
    // Only query financial source tables once their strict migrations
    // are present; otherwise this endpoint remains useful before SQL.
    const integrity = invoice.ready ? await auditFactoryDispatchInvoiceTx(tx, access.companyId, orderId) : null;
    return {
      orderId,
      companyId: access.companyId,
      reconciliation,
      invoice,
      integrity,
      readOnly: true,
      sqlExecutedByAssistant: false,
      note: "This is a live, read-only prerequisite check. It does not run TablePlus SQL, CI checks, financial postings or production deployment.",
    };
  });
}
