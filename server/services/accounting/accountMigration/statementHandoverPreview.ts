import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  accountStatementHandovers,
  companies,
  customers,
  ledgerAccounts,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { getPartyBalance } from "../balances/ledgerBalanceEngine";
import { companyBusinessDate } from "../companyBusinessDate";
import { originalFreightIdentity } from "../../intercompany/historicalFreightAccount";
import { AccountMigrationConflict } from "./accountMigrationConflict";
import { assertHandoverLine, currencyTotals, handoverDigest, type HandoverSourceLine } from "./statementHandoverPlan";
import { resolveStatementHandoverClearing } from "./statementHandoverClearing";

export type StatementHandoverInput = { sourceCompanyId: number; destinationCompanyId: number; accountId: number };
const MAX_CODE = 50;

function freeIdentity(wanted: string, occupied: ReadonlySet<string>, suffix: string, max = MAX_CODE) {
  if (!occupied.has(wanted)) return wanted;
  for (let attempt = 1; attempt < 100; attempt += 1) {
    const tail = attempt === 1 ? `-${suffix}` : `-${suffix}${attempt}`;
    const candidate = `${wanted.slice(0, Math.max(1, max - tail.length))}${tail}`;
    if (!occupied.has(candidate)) return candidate;
  }
  throw new AccountMigrationConflict(`No free identity for ${wanted} in the destination company.`);
}

/**
 * Active intercompany links on the account (to a third company) move with it:
 * the handover re-creates each on the successor so future linked activity
 * reaches the destination. A link into the source or destination itself, or
 * one with an open request, must be resolved first.
 */
async function handoverLinks(tx: DbTransaction, accountId: number, src: number, dest: number) {
  const rows = await tx.execute<{
    id: number;
    label: string | null;
    sourceCompanyId: number;
    sourceLedgerAccountId: number;
    destCompanyId: number;
    destLedgerAccountId: number;
    open: number;
    recipients: string[] | null;
  }>(sql`
    SELECT l.id, l.label, l.source_company_id AS "sourceCompanyId", l.source_ledger_account_id AS "sourceLedgerAccountId",
           l.dest_company_id AS "destCompanyId", l.dest_ledger_account_id AS "destLedgerAccountId",
           (SELECT count(*)::int FROM public.intercompany_payment_requests r WHERE r.link_id=l.id AND r.status='pending') AS open,
           (SELECT array_agg(u.user_id ORDER BY u.id) FROM public.intercompany_link_recipients u WHERE u.link_id=l.id) AS recipients
      FROM public.intercompany_account_links l
     WHERE l.active AND ${accountId} IN(l.source_ledger_account_id,l.dest_ledger_account_id) ORDER BY l.id`);
  for (const link of rows.rows) {
    const other = link.sourceLedgerAccountId === accountId ? link.destCompanyId : link.sourceCompanyId;
    if (other === src || other === dest)
      throw new AccountMigrationConflict(
        `Intercompany link #${link.id} joins the two handover companies; resolve it first.`
      );
    if (Number(link.open) > 0)
      throw new AccountMigrationConflict(
        `Intercompany link #${link.id} has open requests; settle them before the handover.`
      );
  }
  return rows.rows.map(({ open: _open, ...link }) => ({ ...link, recipients: link.recipients ?? [] }));
}

/** Controls that would keep routing new activity to the original account. */
async function heldControls(tx: DbTransaction, accountId: number) {
  const rows = await tx.execute<{ control: string }>(sql`
    SELECT 'reporting pair' FROM public.properties_cutover_reporting_pairs p WHERE ${accountId} IN(p.left_ledger_account_id,p.right_ledger_account_id)
    UNION ALL SELECT 'parent credit setting' FROM public.company_settings s WHERE s.parent_credit_account_id=${accountId}
    UNION ALL SELECT 'child ledger' FROM public.ledger_accounts a WHERE a.parent_id=${accountId} AND a.deleted_at IS NULL
    UNION ALL SELECT 'bank account' FROM public.bank_accounts b WHERE b.linked_ledger_id=${accountId}
    UNION ALL SELECT 'POS cash role' FROM public.user_company_roles r WHERE r.cash_account_id=${accountId}
    UNION ALL SELECT 'location cash account' FROM public.user_location_cash_accounts r WHERE r.cash_account_id=${accountId}
    UNION ALL SELECT 'open purchase order' FROM public.purchase_orders p
      WHERE ${accountId} IN(p.freight_parent_account_id,p.freight_own_account_id)
        AND NOT EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=p.id)
        AND NOT EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
          AND e.payload#>>'{manifest,originalPo,id}'=p.id::text)`);
  return [...new Set(rows.rows.map((row) => row.control))];
}

async function freightBinding(tx: DbTransaction, input: StatementHandoverInput) {
  const rows = await tx.execute<{
    tradeId: number;
    containerId: number;
    sourceCompanyId: number;
    payload: unknown;
  }>(sql`
    SELECT t.id AS "tradeId", t.physical_container_id AS "containerId", e.source_company_id AS "sourceCompanyId", e.payload
      FROM public.intercompany_audit_events e
      JOIN public.intercompany_trades t ON t.id::text=e.source_reference AND t.source_company_id=e.source_company_id
     WHERE e.event_type='properties-historical-otw-converted'
       AND e.payload#>>'{manifest,originalPo,freightPaidBy}'='parent'
       AND e.payload#>>'{manifest,periodicEvidence,freightAccountId}'=${String(input.accountId)}
     ORDER BY t.id`);
  const tradeIds = rows.rows.map((row) => {
    const identity = originalFreightIdentity(row.payload, row.tradeId, row.containerId);
    if (
      identity.originalAccountId !== input.accountId ||
      identity.originalOwnerId !== input.sourceCompanyId ||
      row.sourceCompanyId !== input.destinationCompanyId
    ) {
      throw new AccountMigrationConflict(
        "Converted freight history names another original owner or company; review it before the handover."
      );
    }
    return row.tradeId;
  });
  const legacy = await tx.execute<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM public.purchase_orders p JOIN public.properties_cutover_po_history h ON h.po_id=p.id
     WHERE p.freight_paid_by='parent' AND p.freight_parent_account_id=${input.accountId}`);
  return { tradeIds, legacyPoCount: Number(legacy.rows[0]?.n ?? 0) };
}

/** Read-only plan of one handover; its digest is the execute gate. */
export async function previewStatementHandoverTx(tx: DbTransaction, input: StatementHandoverInput) {
  const { sourceCompanyId, destinationCompanyId, accountId } = input;
  if (sourceCompanyId === destinationCompanyId)
    throw new AccountMigrationConflict("Choose two different companies.", 400);
  const companyRows = await tx
    .select()
    .from(companies)
    .where(inArray(companies.id, [sourceCompanyId, destinationCompanyId]));
  const source = companyRows.find((row) => row.id === sourceCompanyId);
  const destination = companyRows.find((row) => row.id === destinationCompanyId);
  if (!source || !destination || !source.active || !destination.active)
    throw new AccountMigrationConflict("Both companies must exist and be active.", 404);

  const [done] = await tx
    .select({ id: accountStatementHandovers.id })
    .from(accountStatementHandovers)
    .where(eq(accountStatementHandovers.originalAccountId, accountId));
  if (done)
    throw new AccountMigrationConflict(
      `Account #${accountId} was already handed over (receipt #${done.id}); it must not be moved again.`
    );
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, sourceCompanyId)))
    .for("update");
  if (!account) throw new AccountMigrationConflict(`Account #${accountId} is not in ${source.name}.`, 404);
  if (!account.active || account.deletedAt)
    throw new AccountMigrationConflict(`Account #${accountId} is inactive or deleted.`);
  if (account.subType === "account_migration_clearing" || account.accountType === "Intercompany")
    throw new AccountMigrationConflict("Clearing accounts cannot be handed over.");

  const linked = await tx
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.companyId, sourceCompanyId),
        eq(customers.ledgerAccountId, accountId),
        isNull(customers.deletedAt)
      )
    )
    .for("update");
  if (linked.length > 1)
    throw new AccountMigrationConflict(`Account #${accountId} is linked to several customers; review ownership first.`);
  const customer = linked[0] ?? null;

  const held = await heldControls(tx, accountId);
  const links = await handoverLinks(tx, accountId, sourceCompanyId, destinationCompanyId);
  if (held.length)
    throw new AccountMigrationConflict(
      `Account #${accountId} still has live controls (${held.join(", ")}); detach them before the handover.`
    );
  const clearing = await resolveStatementHandoverClearing(tx, sourceCompanyId, destinationCompanyId);

  const hits = await tx
    .select({ entry: voucherEntries, voucher: vouchers })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
    .where(
      customer
        ? or(
            eq(voucherEntries.ledgerAccountId, accountId),
            and(isNull(voucherEntries.ledgerAccountId), eq(voucherEntries.customerId, customer.id))
          )
        : eq(voucherEntries.ledgerAccountId, accountId)
    )
    .orderBy(
      asc(sql`COALESCE(${vouchers.effectiveDate},${vouchers.voucherDate})`),
      asc(vouchers.id),
      asc(voucherEntries.id)
    );
  const foreign = hits.find((hit) => hit.voucher.companyId !== sourceCompanyId);
  if (foreign)
    throw new AccountMigrationConflict(
      `Voucher ${foreign.voucher.voucherNumber} belongs to another company; this account carries an older cross-company move.`
    );
  const targets = {
    originalAccountId: accountId,
    originalCustomerId: customer?.id ?? null,
    successorAccountId: -1,
    successorCustomerId: customer ? -1 : null,
  };
  const live = hits.filter((hit) => !hit.voucher.optional && !hit.voucher.deletedAt);
  for (const hit of live) assertHandoverLine(hit.entry as HandoverSourceLine, targets);
  const skippedVoucherIds = [
    ...new Set(hits.filter((hit) => hit.voucher.optional || hit.voucher.deletedAt).map((hit) => hit.voucher.id)),
  ];
  const voucherIds = [...new Set(live.map((hit) => hit.voucher.id))];
  const protectedRows = voucherIds.length
    ? await tx.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM public.properties_cutover_voucher_history WHERE voucher_id IN (${sql.join(
          voucherIds.map((id) => sql`${id}`),
          sql`,`
        )})`
      )
    : { rows: [{ n: 0 }] };

  const kind = customer ? ("customer" as const) : ("ledger" as const);
  const partyId = customer ? customer.id : accountId;
  const balance = await getPartyBalance(tx, { companyId: sourceCompanyId, kind, id: partyId });
  if (!balance || balance.openingSideAssumed)
    throw new AccountMigrationConflict("The opening balance side is not recorded; set it before the handover.");
  const lineTotal = live.reduce(
    (sum, hit) => sum.plus(toMoney(hit.entry.debitAmount ?? "0")).minus(toMoney(hit.entry.creditAmount ?? "0")),
    toMoney(balance.masterOpening)
  );
  if (!lineTotal.eq(toMoney(balance.closing)) || !toMoney(balance.closing).eq(toMoney(balance.historicalBaseClosing))) {
    throw new AccountMigrationConflict(
      `Account #${accountId} statement does not reconcile to its ledger balance; review it first.`
    );
  }

  const [destLedgers, destCustomers] = await Promise.all([
    tx
      .select({ code: ledgerAccounts.code, name: ledgerAccounts.name })
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.companyId, destinationCompanyId)),
    customer
      ? tx.select({ code: customers.code }).from(customers).where(eq(customers.companyId, destinationCompanyId))
      : Promise.resolve([]),
  ]);
  const handoverDate = await companyBusinessDate(destinationCompanyId, tx);
  const firstDate = live.length ? String(live[0].voucher.effectiveDate ?? live[0].voucher.voucherDate) : handoverDate;
  const freight = await freightBinding(tx, input);
  const [clearingSource, clearingDestination] = await Promise.all([
    getPartyBalance(tx, { companyId: sourceCompanyId, kind: "ledger", id: clearing.sourceAccountId }),
    getPartyBalance(tx, { companyId: destinationCompanyId, kind: "ledger", id: clearing.destinationAccountId }),
  ]);
  const data = {
    version: 1 as const,
    sourceCompanyId,
    sourceCompanyName: source.name,
    destinationCompanyId,
    destinationCompanyName: destination.name,
    original: {
      id: account.id,
      code: account.code,
      name: account.name,
      accountType: account.accountType,
      subType: account.subType,
      openingBalance: String(account.openingBalance ?? "0"),
      openingBalanceSide: account.openingBalanceSide,
    },
    successor: {
      code: freeIdentity(
        account.code,
        new Set(destLedgers.map((row) => row.code)),
        source.code ?? `C${sourceCompanyId}`
      ),
      name: freeIdentity(
        account.name,
        new Set(destLedgers.map((row) => row.name)),
        source.code ?? `C${sourceCompanyId}`,
        200
      ),
    },
    customer: customer
      ? {
          id: customer.id,
          code: customer.code,
          legalName: customer.legalName,
          successorCode: freeIdentity(
            customer.code,
            new Set(destCustomers.map((row) => row.code)),
            source.code ?? `C${sourceCompanyId}`
          ),
        }
      : null,
    clearing: {
      ...clearing,
      sourceBalance: clearingSource?.closing ?? "0.00",
      destinationBalance: clearingDestination?.closing ?? "0.00",
    },
    balance: { kind, partyId, masterOpening: balance.masterOpening, closing: balance.closing },
    perCurrency: currencyTotals(live.map((hit) => hit.entry)),
    liveEntryIds: live.map((hit) => hit.entry.id),
    liveVoucherIds: voucherIds,
    protectedVoucherCount: Number(protectedRows.rows[0]?.n ?? 0),
    skippedVoucherIds,
    firstDate,
    handoverDate,
    freight,
    links,
    historyDigest: handoverDigest(
      live.map((hit) => ({
        e: hit.entry,
        v: [
          hit.voucher.id,
          hit.voucher.voucherNumber,
          hit.voucher.voucherDate,
          hit.voucher.effectiveDate,
          hit.voucher.description,
          hit.voucher.currency,
          hit.voucher.exchangeRate,
        ],
      }))
    ),
  };
  return { data, digest: handoverDigest(data), lines: live };
}

export type StatementHandoverPreview = Awaited<ReturnType<typeof previewStatementHandoverTx>>;
