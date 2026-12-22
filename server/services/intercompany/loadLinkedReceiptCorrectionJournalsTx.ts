import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { verifyLinkedReceiptCorrectionJournals } from "./verifyLinkedReceiptCorrectionJournals";
import { defined } from "@shared/defined";

type Plan = Parameters<typeof verifyLinkedReceiptCorrectionJournals>[0];
type Candidate = NonNullable<Plan["receipt"]>;
type Receipt = Pick<
  Plan,
  | "companyId"
  | "date"
  | "basis"
  | "landedCost"
  | "inventoryAccountId"
  | "gitAccountId"
  | "receiptVoucherId"
  | "localVoucherId"
  | "localChargeTotal"
> & {
  tradeId: number;
  chargeGeneration: string | null;
  requestKey: string;
  replacement: boolean;
  charges: unknown;
};
type JournalHeader = Omit<Candidate, "lines"> & { description: string | null };
type JournalLine = Candidate["lines"][number] & { narration: string | null };
function records<T>(value: unknown): T[] {
  if (value && typeof value === "object" && "rows" in value && Array.isArray(value.rows)) return value.rows as T[];
  throw new Error("Linked journal evidence query did not return rows");
}

function assertLinkedChargeEvidence(charges: unknown): asserts charges is Plan["charges"] {
  if (
    !Array.isArray(charges) ||
    charges.length > 100 ||
    charges.some(
      (c) =>
        !c ||
        typeof c !== "object" ||
        typeof c.kind !== "string" ||
        typeof c.amount !== "string" ||
        !Number.isSafeInteger(c.creditAccountId) ||
        c.creditAccountId <= 0
    )
  ) {
    throw new Error("Malformed linked charge evidence");
  }
}

async function linkedJournalTx(
  tx: CompanyScopedTransaction,
  companyId: number,
  voucherId: number | null,
  kind: string,
  expected: { date: string; sourceId: string; allowedCompensationId: number | null }
) {
  if (voucherId === null) return null;
  const headers = records<JournalHeader>(
    await tx.execute(sql`
    SELECT v.id, v.company_id AS "companyId", COALESCE(v.effective_date,v.voucher_date)::text AS date,
      v.total_amount::text AS total, v.voucher_type AS type, v.currency, v.source_module AS "sourceModule", v.description,
      (v.deleted_at IS NULL AND NOT v.optional AND NOT v.is_hidden AND v.posted_by_engine
        AND v.voucher_date=${expected.date}::date AND COALESCE(v.exchange_rate,1)=1
        AND v.reversal_of_voucher_id IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.vouchers rev WHERE rev.company_id=v.company_id AND rev.reversal_of_voucher_id=v.id)
        AND NOT EXISTS(SELECT 1 FROM public.accounting_posting_requests p
          WHERE p.company_id=v.company_id AND p.source_type='ic-linked-receipt-compensation'
            AND p.source_id LIKE (v.id::text || ':%')
            AND p.voucher_id IS DISTINCT FROM ${expected.allowedCompensationId}::int)
      ) AS available
    FROM public.vouchers v
    JOIN public.accounting_posting_requests p ON p.voucher_id=v.id AND p.company_id=v.company_id
      AND p.source_type=${kind} AND p.source_id=${expected.sourceId}
      AND p.idempotency_key=${kind + ":" + expected.sourceId}
    WHERE v.company_id=${companyId} AND v.id=${voucherId}
    FOR UPDATE OF v
  `)
  );
  if (headers.length !== 1) throw new Error("Original linked voucher posting cannot be verified");
  const lines = records<JournalLine>(
    await tx.execute(sql`
    SELECT v.ledger_account_id AS "ledgerAccountId", a.code, a.account_type AS "accountType",
      COALESCE(v.debit_amount,0)::numeric(20,2)::text AS debit, COALESCE(v.credit_amount,0)::numeric(20,2)::text AS credit,
      v.company_id AS "companyId", (a.active AND a.deleted_at IS NULL) AS active, v.narration,
      (v.ledger_account_id IS NOT NULL AND a.id IS NOT NULL AND v.bank_account_id IS NULL AND
        v.fixed_asset_id IS NULL AND v.supplier_id IS NULL AND v.employee_id IS NULL AND
        v.customer_id IS NULL AND v.factory_supplier_id IS NULL AND
        v.transaction_currency='USD' AND v.historical_exchange_rate=1 AND v.rate_convention='IDENTITY' AND
        v.transaction_debit_amount=COALESCE(v.debit_amount,0) AND v.transaction_credit_amount=COALESCE(v.credit_amount,0) AND
        v.base_debit_amount=COALESCE(v.debit_amount,0) AND v.base_credit_amount=COALESCE(v.credit_amount,0)
      ) AS "ledgerOnly"
    FROM public.voucher_entries v JOIN public.ledger_accounts a ON a.id=v.ledger_account_id AND a.company_id=v.company_id
    WHERE v.voucher_id=${voucherId} AND v.company_id=${companyId}
    ORDER BY v.id
    FOR UPDATE OF v,a
  `)
  );
  const candidate = { ...headers[0], lines };
  // Count all visible destination lines; a non-ledger line must not disappear from the proof.
  const [count] = records<{ n: number }>(
    await tx.execute(sql`
    SELECT count(*)::int AS n FROM public.voucher_entries WHERE voucher_id=${voucherId} AND company_id=${companyId}
  `)
  );
  if (count?.n !== lines.length) throw new Error("Original linked voucher has unsupported posting targets");
  return candidate;
}

function linkedLocalSteps(receipt: Receipt, split: { position: number; voucherId: number }[]) {
  return split.length
    ? split.map((row) => ({
        key: "local" as const,
        position: row.position,
        id: row.voucherId as number | null,
        source: "ic-linked-local-offload-charge",
        sourceId: `${receipt.tradeId}:${row.position}${receipt.chargeGeneration ? ":" + receipt.chargeGeneration : ""}`,
      }))
    : receipt.localVoucherId === null
      ? []
      : [
          {
            key: "local" as const,
            position: 0,
            id: receipt.localVoucherId as number | null,
            source: "ic-linked-local-offload-charges",
            sourceId: String(receipt.tradeId),
          },
        ];
}

export async function loadLinkedReceiptCorrectionJournalsTx(
  tx: CompanyScopedTransaction,
  request: { companyId: number; receiptId: number },
  suspension?: {
    correctionDate: string;
    journals: readonly { originalVoucherId: number; compensationVoucherId: number; replacementVoucherId: null }[];
  }
) {
  if (!Number.isSafeInteger(request.receiptId) || request.receiptId <= 0) throw new Error("Invalid linked receipt");
  const companyId = await assertTransactionCompanyScope(tx, request.companyId);
  const found = records<Receipt>(
    await tx.execute(sql`
    SELECT r.trade_id AS "tradeId", r.destination_company_id AS "companyId",
      r.posting_date::text AS date, r.accounting_basis AS basis, r.landed_cost::text AS "landedCost",
      r.inventory_account_id AS "inventoryAccountId", r.git_account_id AS "gitAccountId",
      r.receipt_voucher_id AS "receiptVoucherId", r.local_charge_voucher_id AS "localVoucherId",
      r.local_charge_total::text AS "localChargeTotal", coalesce(latest.body,a.payload)->'localCharges' AS charges,
      r.request_key AS "requestKey", EXISTS (SELECT 1 FROM public.intercompany_destination_receipts prior WHERE prior.trade_id=r.trade_id AND prior.id<r.id) AS replacement,
      (SELECT c.receipt_generation FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=r.local_charge_voucher_id) AS "chargeGeneration"
    FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.state='active'
      AND t.destination_company_id=r.destination_company_id AND t.relationship_id=r.relationship_id
    JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:' || r.id::text
      AND a.event_type='intercompany-destination-stock-received'
      AND a.relationship_id=r.relationship_id AND a.source_company_id=t.source_company_id
      AND a.payload->>'tradeId'=r.trade_id::text
      AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND a.payload->>'accountingBasis'=r.accounting_basis
      AND a.payload->>'landedCost'=r.landed_cost::text
      AND a.payload->>'localChargeVoucherId' IS NOT DISTINCT FROM r.local_charge_voucher_id::text
      AND a.payload->>'voucherId' IS NOT DISTINCT FROM r.receipt_voucher_id::text
    LEFT JOIN LATERAL (SELECT (SELECT revision.payload FROM public.intercompany_audit_events revision
        WHERE revision.event_type='linked-transport-edit' AND revision.source_reference=r.id::text
          AND revision.relationship_id=r.relationship_id AND revision.source_company_id=t.source_company_id
          AND revision.payload->>'destinationCompanyId'=r.destination_company_id::text
          AND revision.payload->>'tradeId'=r.trade_id::text ORDER BY revision.id DESC LIMIT 1) AS body) latest ON true
    WHERE coalesce(latest.body,a.payload)->>'localChargeTotal'=r.local_charge_total::text AND r.id=${request.receiptId} AND r.destination_company_id=${companyId}
    FOR UPDATE OF t,r
  `)
  );
  if (found.length !== 1) throw new Error("Linked receipt has no verified original accounting evidence");
  const receipt = found[0];
  assertLinkedChargeEvidence(receipt.charges);
  // One Payment per local charge (by position), or the receipt's single legacy journal.
  const split = await loadSplit(tx, receipt, companyId);
  const localSteps = linkedLocalSteps(receipt, split);
  // Lock linked vouchers in id order to avoid inconsistent lock ordering.
  const steps = [
    {
      key: "receipt" as const,
      position: 0,
      id: receipt.receiptVoucherId,
      source: "ic-phase5-destination-receipt",
      sourceId: String(receipt.tradeId) + (receipt.replacement ? ":" + receipt.requestKey : ""),
    },
    ...localSteps,
  ].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  let receiptDoc: Awaited<ReturnType<typeof linkedJournalTx>> = null;
  const indexLocalDocuments = async () => {
    const localDocs = new Map<number, NonNullable<Awaited<ReturnType<typeof linkedJournalTx>>>>();
    for (const step of steps) {
      const match = suspension?.journals.find((row) => row.originalVoucherId === step.id);
      if (
        suspension &&
        step.id !== null &&
        (!match ||
          !Number.isSafeInteger(match.compensationVoucherId) ||
          match.compensationVoucherId < 1 ||
          match.replacementVoucherId !== null)
      )
        throw new Error("Missing suspension journal chain");
      const doc = await linkedJournalTx(tx, companyId, step.id, step.source, {
        date: receipt.date,
        sourceId: step.sourceId,
        allowedCompensationId: match?.compensationVoucherId ?? null,
      });
      if (step.key === "receipt") receiptDoc = doc;
      else if (doc) localDocs.set(step.position, doc);
    }
    return localDocs;
  };
  const localDocs = await indexLocalDocuments();
  const local = localSteps
    .map((step) => localDocs.get(step.position))
    .filter((doc): doc is NonNullable<typeof doc> => !!doc);
  const eligible = verifyLinkedReceiptCorrectionJournals({
    ...receipt,
    receipt: receiptDoc,
    local,
    localVoucherIds: localSteps.map((step) => step.id as number),
    localSplit: split.length > 0,
    charges: receipt.charges,
  });
  // Return the richer snapshots only for exact verifier-approved voucher IDs.
  const approved = new Set(eligible.map((doc) => doc.id));
  const snapshots = [receiptDoc, ...local].filter(
    (doc): doc is NonNullable<typeof doc> => doc !== null && approved.has(doc.id)
  );
  if (suspension) {
    if (
      snapshots.length !== suspension.journals.length ||
      new Set(suspension.journals.map((row) => row.compensationVoucherId)).size !== snapshots.length
    ) {
      throw new Error("Incomplete or duplicate suspension journals");
    }
    const signature = (line: JournalLine, reverse: boolean) =>
      JSON.stringify([
        line.ledgerAccountId,
        reverse ? line.credit : line.debit,
        reverse ? line.debit : line.credit,
        line.narration,
      ]);
    for (const original of snapshots) {
      const match = defined(
        suspension.journals.find((row) => row.originalVoucherId === original.id),
        "suspension journal"
      );
      const id = match.compensationVoucherId;
      const compensation = await linkedJournalTx(tx, companyId, id, "ic-linked-receipt-compensation", {
        date: suspension.correctionDate,
        sourceId: `${original.id}:${request.receiptId}:2`,
        allowedCompensationId: null,
      });
      const getCompensationApproved = () =>
        !compensation ||
        approved.has(id) ||
        compensation.available !== true ||
        compensation.date !== suspension.correctionDate ||
        compensation.currency !== "USD" ||
        compensation.sourceModule !== "INTERCOMPANY_CONTAINER" ||
        compensation.type !== "Journal" ||
        compensation.total !== original.total ||
        compensation.lines.some((line) => line.ledgerOnly !== true || line.active !== true) ||
        JSON.stringify(compensation.lines.map((line) => signature(line, false)).sort()) !==
          JSON.stringify(original.lines.map((line) => signature(line, true)).sort());
      if (getCompensationApproved()) {
        throw new Error("Suspension journals no longer match the original accounting");
      }
    }
  }
  return { receipt, documents: snapshots };
}

async function loadSplit(tx: CompanyScopedTransaction, receipt: Receipt, companyId: number) {
  return records<{ position: number; voucherId: number }>(
    await tx.execute(sql`
    SELECT c.position, c.voucher_id AS "voucherId" FROM public.intercompany_receipt_local_charge_vouchers c
    WHERE c.trade_id=${receipt.tradeId} AND c.destination_company_id=${companyId}
      AND c.receipt_generation=${receipt.chargeGeneration}
    ORDER BY c.position
  `)
  ).map((row) => ({ position: Number(row.position), voucherId: Number(row.voucherId) }));
}
