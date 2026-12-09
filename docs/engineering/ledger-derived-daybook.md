# Ledger-derived Factory daybook and customer balances

Audit item 4.6 (`artifacts/engineering/system-audit-20261209/audit-unification.md`, U-03).
Status on this branch: **read models built and reconciled for the Factory POS sale family; the daybook
reader can read them with `FACTORY_DAYBOOK_SOURCE=ledger` (default `stored` until production reconciles); the old
writes are still in place.**

## The three writes

A Factory transaction is written to three places, by different code:

1. the **ledger** voucher (`vouchers` / `voucher_entries`, through the central posting engine);
2. **daybook** rows in `factory_daybook_entries` (`writeDaybookEntry`, 81 calls, plus 10 direct inserts);
3. **customer balance** rows in `customer_balances` (16 write sites, mostly Factory).

Example, a Factory POS sale (`server/routes/factory/employee-pos/pos-financial/posSaleCreateRecords.ts`
and `server/services/accounting/factoryPosReceipt.ts`):

| Copy | Rows |
|---|---|
| Ledger | voucher `FPOS-RCPT-{sale}`: Dr/Cr cash (received less deductions), Dr each deduction account, Dr customer (unpaid part of a credit sale), Cr `FACTORY_BALE_SALES_INCOME` (sale total) |
| Daybook | `BALE_SALE` (sale total), one `POS_EXPENSE` per deduction |
| Customer balances | credit sale: `SALE` debit (total) and, with a deposit, `PAYMENT` credit (deposit) |

Each copy stores its own currency, amount and USD amount, so they can drift.

## The read models (migration 0068)

All are views with `security_invoker = true`, so the company-scope row security of the tables they
read applies unchanged.

| View | What it is |
|---|---|
| `factory_pos_sale_ledger_lines` | Lines of every live `FPOS-RCPT-{sale}` voucher joined to its sale, with a `line_role`: `income`, `cash`, `deduction` or `customer` |
| `factory_ledger_daybook_rows` | Daybook rows derived from those lines, in `factory_daybook_entries`' shape: `BALE_SALE` from the income line, `POS_EXPENSE` from each deduction line; amounts are the native and USD line amounts; description rebuilt from the sale as the writer builds it |
| `factory_ledger_customer_movements` | Per sale and customer: the net native and USD amount of the customer line (debit positive) |
| `factory_daybook_entries_ledger` | What the daybook reader reads in ledger mode: stored rows of every family not derived yet (and of POS sales without an `FPOS-RCPT` voucher), plus the derived rows. A derived row keeps the id of its stored twin while the old writes exist (row links and edit dialogs keep working); without a twin it gets an id below -1,000,000,000 |
| `factory_ledger_derivation_mismatches` | Every difference between stored and derived, per model (`daybook`, `customer_balance`) and family. Empty = exact |

Daybook rows are compared as a multiset on company, sale, type, date, currency, native amount, USD
amount and description. Customer balances are compared per company, customer, sale and currency on the
net amount (stored `SUM(debit − credit)` of the sale's `FACTORY_POS_SALE` / `FACTORY_POS_DEPOSIT` rows
against the ledger customer line; a fully paid credit sale nets to zero on both sides).

## Proof

- `tests/factory-ledger-derived-daybook.database.test.ts` (real Postgres) writes sales through the real
  routes: USD cash with a deduction, credit with and without a deposit, ZMW cash with two deductions,
  ZMW credit with a deposit, a credit sale edited to cash, and a voided sale. The mismatch view is
  empty; a deliberately drifted stored row is reported (view and script); the daybook page from the
  stored rows equals the page from the ledger; with a drifted stored row, the ledger page still shows
  the voucher amount.
- `scripts/reconcile-ledger-derived-daybook.mjs` runs the comparison on any database
  (`DATABASE_URL=... node scripts/reconcile-ledger-derived-daybook.mjs [--company <id>] [--json]`):
  read-only transaction, maintenance company scope, exit 0 when exact, 1 with a per-company table of
  differences.

## The setting

`FACTORY_DAYBOOK_SOURCE` (`server/services/factory/ledgerDerivedDaybook.ts`):

- `ledger`: `/api/factory/daybook` reads `factory_daybook_entries_ledger`.
- `stored` (default): it reads `factory_daybook_entries` as before.

The default stays `stored`: reconciliation is exact on the seeded data, but it has not been run on
production. **Run the reconciliation script on the production database first; set
`FACTORY_DAYBOOK_SOURCE=ledger` only when it reports no differences.** Any difference it lists is a sale
whose stored daybook copy disagrees with its ledger voucher; in ledger mode the daybook shows the
voucher's figures. Remove the setting (or set it to `stored`) to go back; nothing is lost because the old
writes continue.

Behaviour differences in ledger mode, for POS sale rows only:

- amounts, currency, rate and date are the voucher's; a stored row edited through the daybook edit
  dialog (`PUT /api/factory/daybook/:id`) no longer changes what is shown, which is intended: the
  sale is edited in POS, which re-posts its voucher;
- `fx_rate_to_usd` is the voucher's rate (6 dp) rather than the writer's (8 dp);
- a legacy sale posted before `FPOS-RCPT` (voucher `FPOS-{sale}-{timestamp}`, deposit only) has no
  derived row; its stored rows keep being shown (the view only replaces stored rows of sales that have
  an `FPOS-RCPT` voucher). The script lists such sales as stored rows without a derived row.

Customer balances: no reader is switched yet. The Factory customer statement and balance already read
the ledger and only add `customer_balances` rows as an "unposted" memo
(`services/accounting/balances/unpostedMemo*.ts`, `customers-core/customerLedgerSplit.ts`). Those are
balance-engine modules another work stream is changing; the next step there is to take the memo from
`factory_ledger_derivation_mismatches` (model `customer_balance`) instead of from the stored rows.

## Next steps

1. Run the script on production; fix or re-post the sales it lists.
2. Add the next families to `factory_ledger_daybook_rows` (each with its own reconciliation rows):
   payroll payments, worker advances and repayments, customer order invoices and settlements, supplier
   payments. Families with no ledger voucher (production, bale stock entries, status events such as
   `LOADING_CREATED`) stay stored rows: they are operational events, not money.
3. When a family has read from the ledger for a release with an empty mismatch list, remove its
   daybook and customer-balance writes (`insertSaleDaybookTx`, `recordCreditBalanceTx` for POS) and
   its rows in the stored-table branch of `factory_daybook_entries_ledger`.
