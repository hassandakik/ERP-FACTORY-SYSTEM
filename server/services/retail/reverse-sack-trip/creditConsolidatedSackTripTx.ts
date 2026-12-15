import { and, eq, gt, sql } from "drizzle-orm";
import { customerOrderCharges, customerOrders, retailStockOperations, voucherEntries } from "@shared/schema";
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
import {
  postFactoryVoucherTx,
  type FactoryVoucherLine,
} from "../../factory/factory-voucher-posting/factoryVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { readFactorySackAllocationsTx } from "../retail-sack-custody/readFactorySackOrderChargesTx";
import { readFactorySackSourceTx } from "../retail-sack-custody/readFactorySackSourceTx";
import { requireAuthorizedSackPairTx } from "../retail-sack-custody/factoryRetailSackPair";
import { hasCashRoleTx } from "../retail-sack-custody/factorySackSettlementEvidence";
import { defined } from "@shared/defined";

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const money = (value: unknown) => new MoneyDecimal(String(value));
const operation = "sack_combined_trip_credit";
type CreditTerms = {
  postingDate: string;
  reason: string;
  expectedReceivable: string;
  retailCompanyId: number;
  correctionId: number;
};
const entrySchema = z.object({
  ledger: id,
  customer: id.nullable(),
  debit: z.string(),
  credit: z.string(),
  code: z.string(),
});
const signedInvoice = z.object({
  invoiceNumber: z.string().min(1),
  goodsSubtotal: z.string(),
  postingDate: z.string(),
  voucherIds: z.array(id),
  trips: z.array(z.object({ dispatchId: id, customerTotal: z.string() })),
});

type TripCredit = { tx: DbTransaction; scope: TripPoScope; terms: CreditTerms };
type PostedSource = Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>;
type TripIdentity = Awaited<ReturnType<typeof verifyRetailCorrection>>;
type Invoice = z.infer<typeof signedInvoice>;
type ChargePlan = Awaited<ReturnType<typeof readFactorySackAllocationsTx>>;
type DbRow = Record<string, unknown>;
type Entries = z.infer<typeof entrySchema>[];
type Recognition = Awaited<ReturnType<typeof readSalesRecognition>>;
type CreditEvidence = { source: PostedSource; identity: TripIdentity; invoice: Invoice; plan: ChargePlan };
async function verifyRetailCorrection({ tx, scope, terms }: TripCredit) {
  const pair = { retailCompanyId: terms.retailCompanyId, factoryCompanyId: scope.companyId };
  const request = await requireAuthorizedSackPairTx(tx, pair);
  if (request.companyId !== terms.retailCompanyId || request.userId !== scope.userId)
    throw Error("This return requires unrestricted financial access in both companies");
  await assertTransactionCompanyScope(tx, terms.retailCompanyId);
  const [correction] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, terms.retailCompanyId),
        eq(retailStockOperations.id, terms.correctionId),
        eq(retailStockOperations.operationType, "sack_trip_correction")
      )
    )
    .limit(1)
    .for("update");
  const identity = z
    .object({
      factoryCompanyId: id,
      retailCompanyId: id,
      customerId: id,
      supplierId: id,
      orderId: id,
      dispatchId: id,
      financialId: id,
      revision: id,
      sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .parse(correction?.metadata.identity);
  if (
    identity.factoryCompanyId !== scope.companyId ||
    identity.retailCompanyId !== terms.retailCompanyId ||
    identity.orderId !== scope.orderId ||
    identity.dispatchId !== scope.dispatchId
  )
    throw Error("Commercial return does not belong to this Retail correction");
  if (!(await hasCashRoleTx(tx, identity, scope.userId)))
    throw Error("The Factory and Retail companies both require financial authority for a commercial return");
  return identity;
}

function requireSignedSource(source: PostedSource, identity: TripIdentity) {
  if (
    source.status !== "CONSOLIDATED" ||
    source.financialId !== identity.financialId ||
    source.revision !== identity.revision ||
    source.sourceFingerprint !== identity.sourceFingerprint
  )
    throw Error("The signed Factory invoice revision changed");
}

async function existingCommercialReturn({ tx, scope, terms }: TripCredit, key: string) {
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

async function readCombinedInvoice({ tx, scope }: TripCredit, source: PostedSource) {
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

async function requireOpenCreditDate({ tx, scope, terms }: TripCredit, invoice: Invoice) {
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

async function readOriginalTripLines({ tx, scope }: TripCredit, source: PostedSource) {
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

async function readSalesRecognition({ tx, scope }: TripCredit, source: PostedSource, invoice: Invoice) {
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

async function readFrozenCharges({ tx, scope }: TripCredit, source: PostedSource) {
  return resultRows(
    await tx.execute(sql`
   SELECT kind,ledger_account_id AS ledger,amount::text FROM factory_dispatch_trip_charges
   WHERE company_id=${scope.companyId} AND order_id=${scope.orderId} AND dispatch_id=${scope.dispatchId} AND financial_id=${source.financialId}
     AND revision=${source.revision} AND locked_at IS NOT NULL AND kind IN ('BILLABLE','DISCOUNT') AND amount>0
 `)
  );
}

function checkCommercialLines(
  entries: Entries,
  source: PostedSource,
  customerId: number,
  clear: Recognition["clear"],
  frozenCharges: DbRow[]
) {
  const expected = [
    ...frozenCharges.map((c) =>
      [id.parse(c.ledger), c.kind === "BILLABLE" ? "credit" : "debit", money(c.amount).toFixed(2)].join(":")
    ),
  ];
  if (clear) expected.push([id.parse(clear.ledger), "credit", money(source.goodsSubtotal).toFixed(2)].join(":"));
  const got = entries
    .filter((e) => e.customer === null)
    .map((e) =>
      [e.ledger, money(e.debit).gt(0) ? "debit" : "credit", money(e.debit).plus(e.credit).toFixed(2)].join(":")
    )
    .sort();
  const party = entries.filter((e) => e.customer !== null);
  if (
    JSON.stringify(got) !== JSON.stringify(expected.sort()) ||
    party.length !== (money(source.customerTotal).gt(0) ? 1 : 0) ||
    party.some(
      (e) => e.customer !== customerId || !money(e.debit).eq(source.customerTotal) || !money(e.credit).isZero()
    )
  )
    throw Error("The original trip's customer and commercial charge accounts changed");
}

function buildReturnLines(
  scope: TripPoScope,
  source: PostedSource,
  invoice: Invoice,
  entries: Entries,
  { clear, revenue }: Recognition
) {
  const goodsLine = clear
    ? entries.find(
        (e) => e.customer === null && e.ledger === Number(clear.ledger) && money(e.credit).eq(source.goodsSubtotal)
      )
    : undefined;
  if (clear && !goodsLine) throw Error("No original goods-clearing line found for this truck");
  const lines: FactoryVoucherLine[] = entries.map((e) => ({
    ledgerAccountId: e === goodsLine ? id.parse(defined(revenue, "original revenue line").ledger) : e.ledger,
    customerId: e.customer,
    debit: e.credit,
    credit: e.debit,
    narration: "Return of truck " + scope.dispatchId + " from " + invoice.invoiceNumber,
  }));
  return lines;
}

async function readChargeDebitLedgers(tx: DbTransaction, scope: TripPoScope, customerId: number) {
  const debitEntries = await tx
    .select({ voucherId: voucherEntries.voucherId, ledger: voucherEntries.ledgerAccountId })
    .from(customerOrderCharges)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderCharges.orderId))
    .innerJoin(voucherEntries, eq(voucherEntries.voucherId, customerOrderCharges.voucherId))
    .where(
      and(
        eq(customerOrders.id, scope.orderId),
        eq(customerOrders.companyId, scope.companyId),
        eq(voucherEntries.companyId, scope.companyId),
        eq(voucherEntries.customerId, customerId),
        gt(voucherEntries.debitAmount, "0")
      )
    );
  return new Map(debitEntries.map((entry) => [entry.voucherId, entry.ledger]));
}

async function includeOrderChargeReturns(
  { tx, scope }: TripCredit,
  plan: ChargePlan,
  customerId: number,
  lines: FactoryVoucherLine[]
) {
  const charges = plan.orderChargeJournals.filter((charge) => money(charge.tripShare).gt(0));
  const debitLedgers = charges.length
    ? await readChargeDebitLedgers(tx, scope, customerId)
    : new Map<number, number | null>();
  for (const charge of charges) {
    lines.push(
      {
        ledgerAccountId: charge.ledgerId,
        debit: charge.tripShare,
        narration: "Return of allocated order charge " + charge.id,
      },
      {
        ledgerAccountId: id.parse(debitLedgers.get(charge.voucherId)),
        customerId: customerId,
        credit: charge.tripShare,
        narration: "Customer credit for order charge " + charge.id,
      }
    );
  }
  const customerCredit = lines
    .filter((l) => l.customerId === customerId)
    .reduce((a, l) => a.plus(String(l.credit ?? 0)).minus(String(l.debit ?? 0)), money(0));
  if (!customerCredit.eq(plan.expectedReceivable))
    throw Error("Customer credit differs from signed payable allocation");
}

async function postCreditJournal(
  { tx, scope, terms }: TripCredit,
  source: PostedSource,
  invoice: Invoice,
  lines: FactoryVoucherLine[]
) {
  let voucherId: number | null = null;
  if (lines.length) {
    const posted = await postFactoryVoucherTx(tx, {
      companyId: scope.companyId,
      voucherNumber: `FDSACK-CR-${source.financialId}-${source.revision}`,
      voucherDate: terms.postingDate,
      description: "Commercial return against " + invoice.invoiceNumber + ": " + terms.reason,
      currency: "USD",
      lines,
      source: {
        sourceType: "factory-sack-commercial-credit",
        sourceId: `${source.financialId}:${source.revision}`,
        phase: "credit",
      },
      actor: { userId: scope.userId, username: scope.username, reason: terms.reason },
    });
    if (posted.replayed) throw Error("An unbound commercial credit exists for this Factory truck");
    voucherId = posted.voucher.id;
  }
  return voucherId;
}

async function recordCredit(
  { tx, scope, terms }: TripCredit,
  { source, identity, invoice, plan }: CreditEvidence,
  key: string,
  posted: { voucherId: number | null; original: DbRow[]; revenue: Recognition["revenue"] }
) {
  const { voucherId, original, revenue } = posted;
  const [record] = await tx
    .insert(retailStockOperations)
    .values({
      companyId: scope.companyId,
      operationType: operation,
      idempotencyKey: key,
      referenceId: String(source.financialId),
      createdBy: scope.userId,
      metadata: {
        ...identity,
        correctionId: terms.correctionId,
        invoiceNumber: invoice.invoiceNumber,
        postingDate: terms.postingDate,
        reason: terms.reason,
        amount: plan.expectedReceivable,
        voucherId,
        originalTripVoucherIds: [...new Set(original.map((e) => id.parse(e.voucherId)))],
        salesRecognitionVoucherId: revenue ? id.parse(revenue.id) : null,
        orderCharges: plan.orderChargeJournals,
      },
    })
    .returning({ id: retailStockOperations.id });
  return { voucherId, creditOperationId: record.id, replayed: false };
}

/** The Retail correction coordinator holds both sides of the return. A finalized
 * combined invoice keeps its original journals. This Factory credit returns only
 * this truck's customer billing. Its goods debit uses the recognized sales
 * account, since the combined invoice already cleared the temporary account. */
export async function creditConsolidatedSackTripTx(tx: DbTransaction, scope: TripPoScope, terms: CreditTerms) {
  const credit = { tx, scope, terms };
  const identity = await verifyRetailCorrection(credit);
  await assertTransactionCompanyScope(tx, scope.companyId);
  const source = await loadPostedTripPoSourceTx(tx, scope, true),
    key = `sack-final-credit:${source.financialId}:${source.revision}`;

  requireSignedSource(source, identity);
  const replay = await existingCommercialReturn(credit, key);
  if (replay) return replay;
  const verified = await readFactorySackSourceTx(tx, scope, source.bales[0].baleId);
  const plan = await readFactorySackAllocationsTx(tx, scope, source);
  if (verified.customerId !== identity.customerId || !money(plan.expectedReceivable).eq(terms.expectedReceivable))
    throw Error("The reviewed customer credit changed");

  const invoice = await readCombinedInvoice(credit, source);
  await requireOpenCreditDate(credit, invoice);
  const original = await readOriginalTripLines(credit, source);
  const entries = original.map((row) => entrySchema.parse(row));

  const recognition = await readSalesRecognition(credit, source, invoice);
  const charges = await readFrozenCharges(credit, source);
  checkCommercialLines(entries, source, verified.customerId, recognition.clear, charges);
  const lines = buildReturnLines(scope, source, invoice, entries, recognition);
  await includeOrderChargeReturns(credit, plan, verified.customerId, lines);
  const voucherId = await postCreditJournal(credit, source, invoice, lines);
  return recordCredit(credit, { source, identity, invoice, plan }, key, {
    voucherId,
    original,
    revenue: recognition.revenue,
  });
}
