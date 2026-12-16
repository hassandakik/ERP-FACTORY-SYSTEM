// Extracted from ./creditConsolidatedSackTripTx.ts
import { and, eq, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import {
  loadPostedTripPoSourceTx,
  type TripPoScope,
} from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../../accounting/voucherCorrectionHelpers";

export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const money = (value: unknown) => new MoneyDecimal(String(value));
export const operation = "sack_combined_trip_credit";
export type CreditTerms = {
  postingDate: string;
  reason: string;
  expectedReceivable: string;
  retailCompanyId: number;
  correctionId: number;
};
const signedInvoice = z.object({
  invoiceNumber: z.string().min(1),
  goodsSubtotal: z.string(),
  postingDate: z.string(),
  voucherIds: z.array(id),
  trips: z.array(z.object({ dispatchId: id, customerTotal: z.string() })),
});

export type TripCredit = { tx: DbTransaction; scope: TripPoScope; terms: CreditTerms };
export type PostedSource = Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>;
export type Invoice = z.infer<typeof signedInvoice>;

export async function existingCommercialReturn({ tx, scope, terms }: TripCredit, key: string) {
  const [prior] = await tx
    .select()
    .from(retailStockOperations)
    .where(and(eq(retailStockOperations.companyId, scope.companyId), eq(retailStockOperations.idempotencyKey, key)))
    .limit(1)
    .for("update");
  if (prior) {
    if (
      prior.operationType !== operation ||
      prior.metadata.correctionId !== terms.correctionId ||
      prior.metadata.retailCompanyId !== terms.retailCompanyId ||
      prior.metadata.reason !== terms.reason ||
      prior.metadata.postingDate !== terms.postingDate ||
      prior.metadata.amount !== terms.expectedReceivable
    )
      throw Error("This truck already has a different commercial return");
    return {
      voucherId: id.nullable().parse(prior.metadata.voucherId),
      creditOperationId: prior.id,
      replayed: true,
    };
  }
}

export async function readCombinedInvoice({ tx, scope }: TripCredit, source: PostedSource) {
  const [signed] = resultRows(
    await tx.execute(sql`
   SELECT c.finalization_details AS details,c.invoice_number AS invoice,o.invoice_number AS "orderInvoice"
   FROM factory_dispatch_order_consolidations c JOIN customer_orders o ON o.id=c.order_id AND o.company_id=c.company_id
   WHERE c.company_id=${scope.companyId} AND c.order_id=${scope.orderId} AND o.status='FINALIZED' AND c.status='FINALIZED'
   FOR UPDATE OF c
 `)
  );
  const invoice = signedInvoice.parse(signed?.details);
  if (
    signed?.invoice !== invoice.invoiceNumber ||
    signed.orderInvoice !== invoice.invoiceNumber ||
    !invoice.trips.some((t) => t.dispatchId === scope.dispatchId && money(t.customerTotal).eq(source.customerTotal))
  )
    throw Error("The combined invoice does not contain this truck's signed customer amount");
  return invoice;
}

export async function requireOpenCreditDate({ tx, scope, terms }: TripCredit, invoice: Invoice) {
  const today = await companyBusinessDate(scope.companyId, tx),
    closed = await companyClosedThroughTx(tx, scope.companyId);
  if (
    terms.postingDate !== today ||
    terms.postingDate < invoice.postingDate ||
    (closed && terms.postingDate <= closed) ||
    terms.reason.trim().length < 10
  )
    throw Error("The Factory credit requires an open current accounting date and return reason");
}

export async function readOriginalTripLines({ tx, scope }: TripCredit, source: PostedSource) {
  return resultRows(
    await tx.execute(sql`
   SELECT e.ledger_account_id AS ledger,e.customer_id AS customer,e.debit_amount::text AS debit,e.credit_amount::text AS credit,
     a.code,v.id AS "voucherId"
   FROM factory_dispatch_trip_postings p JOIN vouchers v ON v.company_id=p.company_id AND p.voucher_ids @> jsonb_build_array(v.id)
   JOIN accounting_posting_requests apr ON apr.company_id=v.company_id AND apr.voucher_id=v.id
     AND apr.idempotency_key='infra:' || apr.source_type || ':' || apr.source_id
   JOIN voucher_entries e ON e.company_id=v.company_id AND e.voucher_id=v.id
   JOIN ledger_accounts a ON a.company_id=v.company_id AND a.id=e.ledger_account_id
   WHERE p.company_id=${scope.companyId} AND p.order_id=${scope.orderId} AND p.dispatch_id=${scope.dispatchId} AND p.financial_id=${source.financialId}
     AND p.kind='POST' AND p.posting_revision=${source.revision} AND p.source_fingerprint=${source.sourceFingerprint}
     AND v.voucher_number=${`FDTR-${scope.companyId}-${scope.dispatchId}-${source.revision}`}
     AND apr.source_type='factory-dispatch-trip' AND apr.source_id=${`${source.financialId}:${source.revision}:receivable`}
     AND v.source_module='FACTORY' AND v.currency='USD' AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false) AND v.reversal_of_voucher_id IS NULL
   ORDER BY e.id
 `)
  );
}

export async function readSalesRecognition({ tx, scope }: TripCredit, source: PostedSource, invoice: Invoice) {
  const salesJournal = money(source.goodsSubtotal).gt(0)
    ? resultRows(
        await tx.execute(sql`
   SELECT v.id,a.code,e.ledger_account_id AS ledger,e.debit_amount::text AS debit,e.credit_amount::text AS credit,e.customer_id AS customer
   FROM vouchers v JOIN accounting_posting_requests apr ON apr.company_id=v.company_id AND apr.voucher_id=v.id
     AND apr.idempotency_key='infra:' || apr.source_type || ':' || apr.source_id
   JOIN voucher_entries e ON e.company_id=v.company_id AND e.voucher_id=v.id
   JOIN ledger_accounts a ON a.company_id=v.company_id AND a.id=e.ledger_account_id
   WHERE v.company_id=${scope.companyId} AND v.voucher_number=${`FDINV-${scope.companyId}-${scope.orderId}-CLEARING`}
     AND v.source_module='FACTORY' AND v.currency='USD' AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false) AND v.reversal_of_voucher_id IS NULL
     AND apr.source_type='factory-dispatch-combined-invoice' AND apr.source_id=${`${scope.companyId}:${scope.orderId}:clearing`}
     AND NOT EXISTS(SELECT 1 FROM vouchers rv WHERE rv.company_id=v.company_id AND rv.reversal_of_voucher_id=v.id AND rv.deleted_at IS NULL AND NOT COALESCE(rv.optional,false))
 `)
      )
    : [];
  const revenue = salesJournal.find(
    (e) =>
      e.code === "FACTORY_BALE_SALES_INCOME" &&
      e.customer === null &&
      money(e.credit).eq(invoice.goodsSubtotal) &&
      money(e.debit).isZero()
  );
  const clear = salesJournal.find(
    (e) =>
      e.code === "FACTORY_DISPATCH_CLEARING" &&
      e.customer === null &&
      money(e.debit).eq(invoice.goodsSubtotal) &&
      money(e.credit).isZero()
  );
  if (
    money(source.goodsSubtotal).gt(0) &&
    (salesJournal.length !== 2 ||
      !revenue ||
      !clear ||
      revenue.id !== clear.id ||
      !invoice.voucherIds.includes(id.parse(revenue.id)))
  )
    throw Error("Original combined invoice sales recognition does not reconcile");
  return { clear, revenue };
}
