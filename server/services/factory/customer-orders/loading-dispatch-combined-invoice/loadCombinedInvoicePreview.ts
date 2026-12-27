import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import { assertFactoryDispatchReleaseReadyTx } from "../../dispatchReleaseReadiness";
import { resultRows } from "../../../../lib/queryResult";
import { loadCombinedInvoicePlanTx } from "./loadingDispatchCombinedInvoiceService";
import type { CombinedInvoiceScope } from "./loadCombinedInvoicePlanTxHelpers";

export function loadCombinedInvoicePreview(s: CombinedInvoiceScope & { role: string }) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    await assertFactoryDispatchReleaseReadyTx(tx, "FINAL_INVOICE");
    const [final] = resultRows(
      await tx.execute(sql`
          SELECT c.status,c.invoice_number AS "invoiceNumber",
                 c.reconciliation_fingerprint AS "fingerprint",
                 c.finalization_details AS "details",
                 o.status AS "orderStatus",o.invoice_number AS "orderInvoiceNumber"
            FROM factory_dispatch_order_consolidations c
            JOIN customer_orders o ON o.id=c.order_id AND o.company_id=c.company_id
           WHERE c.company_id=${s.companyId} AND c.order_id=${s.orderId} LIMIT 1
        `)
    );
    if (final?.status === "FINALIZED") {
      const detail = final.details && typeof final.details === "object" ? final.details : {};
      return {
        finalized: true,
        ready: false,
        blockingReasons: [],
        fingerprint: String(final.fingerprint),
        invoiceNumber: String(final.invoiceNumber),
        finalization: detail,
        orderConsistent: final.orderStatus === "FINALIZED" && final.orderInvoiceNumber === final.invoiceNumber,
      };
    }
    const { plan } = await loadCombinedInvoicePlanTx(tx, s);
    return { finalized: false, invoiceNumber: null, finalization: null, ...plan };
  });
}
