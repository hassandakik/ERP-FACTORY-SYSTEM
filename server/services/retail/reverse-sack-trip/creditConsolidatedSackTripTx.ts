import { and, eq, gt, sql } from "drizzle-orm";
import { customerOrderCharges, customerOrders, retailStockOperations, voucherEntries } from "@shared/schema";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import {
  loadPostedTripPoSourceTx,
  type TripPoScope,
} from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";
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
import {
  id,
  money,
  operation,
  type CreditTerms,
  type TripCredit,
  type PostedSource,
  type Invoice,
  existingCommercialReturn,
  readCombinedInvoice,
  requireOpenCreditDate,
  readOriginalTripLines,
  readSalesRecognition,
} from "./sackTripCreditEvidence";
const entrySchema = z.object({
  ledger: id,
  customer: id.nullable(),
  debit: z.string(),
  credit: z.string(),
  code: z.string(),
});
type TripIdentity = Awaited<ReturnType<typeof verifyRetailCorrection>>;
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
