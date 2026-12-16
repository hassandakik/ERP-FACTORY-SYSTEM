/**
 * Phase 2: READ-ONLY company-scoped four-category USD monetary valuation.
 *
 * This engine NEVER updates vouchers, currency openings, journal amounts or FX
 * gain/loss accounts. It aggregates posted original-currency entries using the
 * ledger balance engine's customer/ledger/bank attribution rules and returns
 * separate reporting translations. Phase 4+ consumers must NOT append these
 * values to the book balances; they replace only their uniquely keyed rows.
 */
import { db, type DbTransaction } from "../../../db";
import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { datedMonetaryRateTx, fxDay, MonetaryFxError } from "./monetaryFxRates";
import { companyBusinessDate } from "../companyBusinessDate";
import { customerLinksBody, noNonCustomerTarget } from "../balances/partyLineRules";
import {
  canonicalMonetaryCurrency,
  monetaryFxEligibility,
  type MonetaryFxEligibilityOptions,
  type MonetaryFxRate,
  type MonetaryFxRateMap,
} from "./monetaryFxValuationCore";
import { buildMonetaryFxValuationResult } from "./monetaryFxValuationServiceResult";
import type {
  MonetaryFxValuationResult,
  MonetaryMasterRow,
  NativeMovementRow,
} from "./monetaryFxValuationServiceTypes";

export type { MonetaryFxValuationResult, MonetaryFxValuationRow } from "./monetaryFxValuationServiceTypes";

/**
 * Master openings. Mirrors ledgerBalanceEngine.loadOpenings:
 * - every customer has ONE own opening;
 * - the ledger account linked to a customer has NO independent row;
 * - the bank has its own opening (bank-only postings separately attributed).
 * Do not filter soft-deleted master rows here: the balance engine does not
 * drop their still-posted financial history. Expose their deleted state.
 */
export async function loadMonetaryMasters(tx: DbTransaction, companyId: number): Promise<MonetaryMasterRow[]> {
  const result = await tx.execute(
    readSql(
      `
    WITH customer_links AS (${customerLinksBody("$1")})
    SELECT 'ledger'::text AS kind, la.id, la.code, la.name, la.account_type,
           la.sub_type, (la.deleted_at IS NOT NULL) AS deleted,
           NULL::integer AS linked_ledger_id,
           la.opening_balance::text, la.opening_balance_side::text,
           la.opening_balance_native_amount::text,
           la.opening_balance_currency::text,
           la.opening_balance_base_amount::text
      FROM ledger_accounts la
     WHERE la.company_id = $1
       AND NOT EXISTS (SELECT 1 FROM customer_links cl WHERE cl.ledger_account_id = la.id)
    UNION ALL
    SELECT 'bank', b.id, b.code, b.name, 'Bank', NULL,
           (b.deleted_at IS NOT NULL), b.linked_ledger_id,
           b.opening_balance::text, b.opening_balance_side::text,
           b.opening_balance_native_amount::text,
           b.opening_balance_currency::text,
           b.opening_balance_base_amount::text
      FROM bank_accounts b WHERE b.company_id = $1
    UNION ALL
    SELECT 'customer', c.id, c.code, c.legal_name, 'Customer', NULL,
           (c.deleted_at IS NOT NULL), cl.ledger_account_id,
           c.opening_balance::text, c.opening_balance_side::text,
           c.opening_balance_native_amount::text,
           c.opening_balance_currency::text,
           c.opening_balance_base_amount::text
      FROM customers c
      LEFT JOIN customer_links cl ON cl.customer_id = c.id
     WHERE c.company_id = $1
  `,
      companyId
    )
  );
  return resultRows<MonetaryMasterRow & Record<string, unknown>>(result);
}

/**
 * Mirror ledgerBalanceEngine.loadLines attribution. The native and historical
 * columns are derived from the SAME voucher line, with the SAME posted filter.
 * A legacy USD voucher with no dual-currency metadata is explicitly USD; an
 * incomplete foreign voucher is UNRESOLVED, never implicitly USD.
 *
 * Only source entries booked through the company business date enter the
 * current-day valuation. This function must not be used for historic-report
 * reconstruction without enforcing historical created/deleted knowledge.
 */
export async function loadNativeMovements(
  tx: DbTransaction,
  companyId: number,
  businessDate: string
): Promise<NativeMovementRow[]> {
  const result = await tx.execute(
    readSql(
      `
    WITH customer_links AS (${customerLinksBody("$1")}),
    latest_fx AS (${latestPostedRevaluationSql}),
    manual_keys AS (
      SELECT DISTINCT jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(a.changes #> '{fxCorrection,new,bookOverrideKeys}')='array'
          THEN a.changes #> '{fxCorrection,new,bookOverrideKeys}' ELSE '[]'::jsonb END
      ) AS account_key
      FROM latest_fx f JOIN audit_log a
        ON a.company_id=$1 AND a.table_name='vouchers' AND a.action='repair'
        AND a.changes #>> '{fxCorrection,new,replacementVoucherId}'=f.id::text
      UNION
      -- Zambia's same-day cash journal edits use the operator's confirmed
      -- book amounts. Require the original base-only line in the audit log
      -- so ordinary native-USD cash journals cannot suppress translation.
      SELECT 'ledger:' || e.ledger_account_id::text
      FROM latest_fx f
      JOIN voucher_entries e ON e.voucher_id=f.id AND e.company_id=$1
      JOIN ledger_accounts l ON l.id=e.ledger_account_id AND l.company_id=$1
      WHERE $1=19 AND f.booked_on=$2::date AND lower(trim(l.account_type))='cash'
        AND e.transaction_currency='USD' AND e.rate_convention='IDENTITY'
        AND EXISTS (
          SELECT 1 FROM audit_log a
          WHERE a.company_id=$1 AND a.table_name='voucher_entries' AND a.action='row_delete'
            AND a.changes #>> '{row,old,voucher_id}'=f.id::text
            AND a.changes #>> '{row,old,ledger_account_id}'=e.ledger_account_id::text
            AND a.changes #>> '{row,old,rate_convention}'='BASE_ONLY_REVALUATION'
        )
    ),
    posted AS (
      SELECT ve.ledger_account_id, ve.bank_account_id, ve.fixed_asset_id,
             ve.supplier_id, ve.employee_id, ve.factory_supplier_id, ve.customer_id,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN CASE WHEN UPPER(TRIM(ve.transaction_currency)) = 'XOF'
                           THEN 'CFA' ELSE UPPER(TRIM(ve.transaction_currency)) END
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN 'USD'
               ELSE '__UNRESOLVED__'
             END AS entry_currency,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                 AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                 AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN ve.transaction_debit_amount::numeric - ve.transaction_credit_amount::numeric
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN COALESCE(ve.debit_amount, 0)::numeric - COALESCE(ve.credit_amount, 0)::numeric
               ELSE 0::numeric
             END AS native_net,
             CASE
               WHEN ve.transaction_currency IS NOT NULL
                 AND ve.transaction_debit_amount IS NOT NULL AND ve.transaction_credit_amount IS NOT NULL
                 AND ve.base_debit_amount IS NOT NULL AND ve.base_credit_amount IS NOT NULL
                 THEN ve.base_debit_amount::numeric - ve.base_credit_amount::numeric
               WHEN COALESCE(UPPER(TRIM(v.currency)), 'USD') = 'USD'
                 AND COALESCE(UPPER(TRIM(ve.transaction_currency)), 'USD') = 'USD'
                 THEN COALESCE(ve.base_debit_amount,ve.debit_amount,0)::numeric -
                      COALESCE(ve.base_credit_amount,ve.credit_amount,0)::numeric
               ELSE 0::numeric
             END AS historical_base_net,
             COALESCE(ve.debit_amount, 0)::numeric - COALESCE(ve.credit_amount, 0)::numeric AS posted_net
        FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
       WHERE v.company_id = $1 AND v.optional = false AND v.deleted_at IS NULL
         AND COALESCE(v.effective_date,v.voucher_date) <= $2::date
    ),
    attributed AS (
      SELECT
        CASE
          WHEN p.ledger_account_id IS NOT NULL AND la.id IS NULL THEN 'missingAccount'
          WHEN p.ledger_account_id IS NOT NULL AND cl.customer_id IS NOT NULL THEN 'customer'
          WHEN p.ledger_account_id IS NOT NULL THEN 'ledger'
          WHEN p.bank_account_id IS NOT NULL THEN 'bank'
          WHEN p.fixed_asset_id IS NOT NULL THEN 'fixedAsset'
          WHEN p.supplier_id IS NOT NULL THEN 'supplier'
          WHEN p.employee_id IS NOT NULL THEN 'employee'
          WHEN p.factory_supplier_id IS NOT NULL THEN 'factorySupplier'
          WHEN p.customer_id IS NOT NULL AND ${noNonCustomerTarget("p")} THEN 'customer'
          ELSE 'unassigned'
        END AS kind,
        CASE WHEN cl.customer_id IS NOT NULL THEN cl.customer_id
             ELSE COALESCE(p.ledger_account_id,p.bank_account_id,p.fixed_asset_id,
                           p.supplier_id,p.employee_id,p.factory_supplier_id,p.customer_id)
        END AS target_id,
        p.entry_currency, p.native_net, p.historical_base_net, p.posted_net
      FROM posted p
      LEFT JOIN ledger_accounts la ON la.id = p.ledger_account_id AND la.company_id = $1
      LEFT JOIN customer_links cl ON cl.ledger_account_id = la.id
    )
    SELECT kind, target_id, entry_currency,
           SUM(native_net)::text AS native_net,
           SUM(historical_base_net)::text AS historical_base_net,
           SUM(posted_net)::text AS posted_net,
           COUNT(*) FILTER (WHERE entry_currency = '__UNRESOLVED__')::text AS unresolved_count,
           EXISTS (SELECT 1 FROM manual_keys mk WHERE mk.account_key=kind || ':' || target_id::text) AS manual_fx_book_override
    FROM attributed
    WHERE kind IN ('ledger', 'bank', 'customer') AND target_id IS NOT NULL
    GROUP BY kind, target_id, entry_currency
  `,
      companyId,
      businessDate
    )
  );
  return resultRows<NativeMovementRow & Record<string, unknown>>(result);
}

/**
 * Parameterize the two static report queries as Drizzle SQL fragments.
 * Every $1 / $2 is converted into a bound parameter, not interpolated SQL.
 * This keeps tenant RLS context and every SELECT on the same transaction.
 */
function readSql(query: string, companyId: number, businessDate?: string) {
  const chunks = query
    .split(/(\$1|\$2)/g)
    .filter(Boolean)
    .map((chunk) => (chunk === "$1" ? sql`${companyId}` : chunk === "$2" ? sql`${businessDate}` : sql.raw(chunk)));
  return sql.join(chunks, sql``);
}

/** The existing audited datedMonetaryRateTx is authoritative for directions/conflicts. */
async function resolveValuationRates(
  tx: DbTransaction,
  companyId: number,
  day: string,
  currencies: ReadonlySet<string>
): Promise<{ rates: MonetaryFxRateMap; errors: Record<string, string> }> {
  const rates = new Map<string, MonetaryFxRate>();
  const errors: Record<string, string> = {};
  for (const code of [...currencies].sort()) {
    if (code === "USD") continue;
    try {
      const quote = await datedMonetaryRateTx(tx, companyId, code, day);
      if (!quote) {
        errors[code] = "FX_RATE_MISSING";
        continue;
      }
      rates.set(code, {
        currency: code,
        rate: quote.source === "DIRECT_RECORDED" ? quote.rateUnitPerBase : quote.rateBasePerUnit,
        direction: quote.source === "DIRECT_RECORDED" ? "FOREIGN_PER_USD" : "USD_PER_FOREIGN",
        effectiveDate: quote.effectiveDate,
      });
    } catch (error) {
      if (!(error instanceof MonetaryFxError)) throw error;
      // A conflicting stored EUR rate must not prevent a valid CFA account
      // from being valued. It does, however, make all affected EUR rows
      // provisional until an audited rate-history repair is approved.
      errors[code] = error.code;
    }
  }
  return { rates, errors };
}

/** Primary Phase 2 read model. No rate writes or posting side effects. */
export async function getMonetaryFxValuation(
  companyId: number,
  // Only trusted server-side policy data may approve additional monetary assets.
  policy: MonetaryFxEligibilityOptions = {},
  // An explicit accounting date is used only by the guarded FX correction preview.
  asOfDate?: string
): Promise<MonetaryFxValuationResult> {
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new Error("A selected company is required.");
  return db.transaction(async (tx) => {
    // One consistent account/rate snapshot; never hold a writable transaction.
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    await assertTransactionCompanyScope(tx, companyId);
    const [company] = resultRows<{ base_currency: string | null } & Record<string, unknown>>(
      await tx.execute(sql`SELECT base_currency FROM companies WHERE id = ${companyId}`)
    );
    if (!company) throw new Error("Company not found.");
    const businessDate = fxDay(asOfDate ?? (await companyBusinessDate(companyId, tx)));
    const baseCurrency = canonicalMonetaryCurrency(company.base_currency) ?? "USD";
    const masters = await loadMonetaryMasters(tx, companyId);
    const movements = await loadNativeMovements(tx, companyId, businessDate);
    // Only rate-check eligible accounts. A malformed or unrelated currency on
    // a supplier/nonmonetary/ambiguous Asset must not poison every valuation.
    const eligibleKeys = new Set<string>();
    const currencies = new Set<string>();
    for (const master of masters) {
      // prettier-ignore
      const eligibility = monetaryFxEligibility({
        kind: master.kind, id: Number(master.id), code: master.code,
        name: master.name, accountType: master.account_type, subType: master.sub_type,
      }, policy);
      if (eligibility === "excluded" || eligibility === "needs_review") continue;
      eligibleKeys.add(`${master.kind}:${master.id}`);
      const currency = canonicalMonetaryCurrency(master.opening_balance_currency);
      if (currency) currencies.add(currency);
    }
    for (const movement of movements) {
      if (!eligibleKeys.has(`${movement.kind}:${movement.target_id}`)) continue;
      const currency = canonicalMonetaryCurrency(movement.entry_currency);
      if (currency) currencies.add(currency);
    }
    const rateResolution =
      baseCurrency === "USD"
        ? await resolveValuationRates(tx, companyId, businessDate, currencies)
        : { rates: new Map<string, MonetaryFxRate>(), errors: {} as Record<string, string> };
    return buildMonetaryFxValuationResult(
      companyId,
      policy,
      businessDate,
      baseCurrency,
      masters,
      movements,
      rateResolution
    );
  });
}

const latestPostedRevaluationSql = `
      SELECT v.id, COALESCE(v.effective_date,v.voucher_date) AS booked_on
      FROM accounting_posting_requests p JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
      WHERE p.company_id=$1 AND p.source_type='fx-unrealized-revaluation'
        AND v.optional=false AND v.deleted_at IS NULL
        AND COALESCE(v.effective_date,v.voucher_date) <= $2::date
        AND NOT EXISTS (SELECT 1 FROM vouchers rev WHERE rev.company_id=v.company_id
          AND rev.reversal_of_voucher_id=v.id AND rev.deleted_at IS NULL
          AND COALESCE(rev.effective_date,rev.voucher_date) <= $2::date)
      ORDER BY COALESCE(v.effective_date,v.voucher_date) DESC, v.id DESC LIMIT 1
    `;
