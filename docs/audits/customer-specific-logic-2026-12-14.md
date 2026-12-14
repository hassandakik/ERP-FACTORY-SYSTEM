# Customer-specific logic baked into core — audit (2026-12-14)

**Scope:** Read-only source audit of tenant-specific (per-company / per-contract / per-date)
logic in core ERP code. No code behavior, schema, or financial posting was changed by this
audit. Purpose: record what is already correctly data-driven, what is a genuine baked-in-tenant
smell, and — for each smell — whether it can be de-hardcoded safely or needs an owner decision.

## Verdict

The two largest apparent smells are **already config/data-driven and are not debt**:

- **Currency / Zambia (ZMW) handling** branches on each company's configured
  `displayCurrency` / `baseCurrency === "ZMW"` (`client/src/lib/moneyDisplay.ts`,
  `shared/companyRatePolicy.ts`), not on a tenant id. Correct multi-tenant config.
- **Golden Coast detection** resolves from data, not a literal id:
  `server/routes/helpers/intercompanyHelpersHelpers.ts` `isGoldenCoastCompany()` keys off the
  **ledger-account subtype** (`gc_partner_capital` / `gc_owner_capital`), and
  `server/routes/golden-coast-accounting/goldenCoastAccountingRoutes.ts` gates on **company
  type** (`supplier_partner`) + base currency. These are the precedent pattern the rest should
  follow ("derive from data, not id").

What genuinely remains is hardcoded **company ids, contract ids, and calendar dates**. A
per-company configuration home already exists — the `company_settings` table
(`shared/schema/common.ts:159`), keyed uniquely by `companyId`, already holds company-specific
flags (e.g. `posExcelImportEnabled`), account references (`parentCreditAccountId`,
`spPosPayableAccountId`, `spPosProfitAccountId`) and a reporting baseline date
(`spPosProfitBaselineDate`), read and written through `server/storage/accounting/intercompany.ts`.
No *existing field* covers these specific report exceptions, so a clean "literal → existing field"
swap is not available today — but de-hardcoding the safe findings should **add a field to
`company_settings`** (a small migration + backfill), not design a new mechanism or registry. The
risky findings are load-bearing financial code whose tests encode the ids.

## Findings

### Report-only (post nothing; safe to touch, but need a config home)

1. **Company-12 payroll-overpayment exclusion** — `server/lib/payrollOverpaymentReporting.ts`.
   `companyId === 12` + an exact account **name** (`"Payroll Overpayments Receivable - October
   2026"`). Hides one account from management/Net-Position dashboards only; the asset and its
   balanced vouchers (#17120/#17121) stay posted and visible in the trial balance and GL. One
   isolated predicate behind a single import, consumed by four read paths
   (`server/netPositionHelper.ts`, `server/routes/accounts/loadAccountListBalances.ts`,
   `server/routes/factory/employee-pos/netPositionLedgerClassification.ts`,
   `server/services/accounting/netPositionRules.ts`). **Dedicated test:**
   `tests/payroll-overpayment-management-report.test.ts` (+ net-position parity tests).

2. **GC "LSHI movement" pilot** — `shared/gcLshiMovement.ts`
   (`GC_LSHI_MOVEMENT_COMPANY_ID = 1`, `GC_LSHI_MOVEMENT_START = "2026-12-09"`), used in
   `server/services/accounting/erpNetPositionClassifier.ts`. File comment confirms it is a
   report cutoff that "neither changes the ledger"; no dedicated classifier-branch test located.

### Financial / posting (RISKY — do not touch as a quick fix)

3. **Golden Coast Phase-3 cutover date** — `GOLDEN_COAST_PHASE3_CUTOVER_DATE = "2026-09-01"` in
   `server/services/accounting/golden-coast-cutover/goldenCoastCutover.ts` (used in the opening-
   balance posting description + cutover payload). Tied to one customer's go-live; sits in
   opening-balance posting. Medium risk. Test: `goldenCoastCutover.test.ts`.

4. **HADI payment-reallocation / unlink** — `server/services/rental/hadiRentalUnlinkPolicy.ts`
   (`HADI_UNLINK_CONTRACT_IDS = [2, 7, 8, 29, 30]`), gated on `companyId === 13`
   (`server/routes/balance-repair/registerPaymentReallocationRoutes.ts`) and
   `companyId === 1 && contractCompanyId === 13`
   (`server/services/rental/rentalPaymentPostingServicePostScheduledGroup.ts`). Specific customer
   + literal company ids + a fixed contract-id set, deep in payment posting/allocation. High risk.

5. **Kitwe rental accrual (RISKIEST)** — `server/services/rental/rentalPeriodService.ts`
   `isKitweCalendarMonthContract` → `contractId === 52 || 53`, gated by env
   `KITWE_CALENDAR_RENT_20261202_RECONCILED`, plus a half-rate month and pinned due date;
   company ids 1/13/19 and contracts 52/53 woven into accrual math across
   `server/routes/rental/shared/accrualContext.ts`, `.../accrual.ts`,
   `.../accrualEnsureMonthlyForCompany.ts`,
   `server/services/rental/rentalPaymentPostingServicePostGroupCore.ts`. Tests
   (`tests/kitwe-rental-accounting.test.ts`, `tests/kitwe-rent-payable-fx.test.ts`,
   `tests/daily-rental-accrual-job.test.ts`) **encode the hardcoded ids**, so de-hardcoding means
   rewriting the financial tests too.

### Lower-signal / acceptable

- Branding "Dakzo Systems" (`client/src/components/DakzoBrand.tsx`, `capacitor.config.ts`) —
  product brand, not tenant logic.
- Migrated-voucher prefix guard (`server/lib/migratedVoucherGuard.ts` +
  `client/src/lib/migratedVoucherGuard.ts`) — pattern-based, tested; customer-named but low risk.

## Recommendation / disposition

- **Findings 3–5 (financial/posting): do not refactor as a cleanup.** They are load-bearing
  posting/accrual logic on a system that auto-deploys to production on merge, and their tests
  encode the ids. They belong to the accounting/rental area owner behind a designed config
  mechanism, not a mechanical sweep.
- **Findings 1–2 (report-only): deferred pending a config decision.** The de-hardcode is feasible
  **without new infrastructure** — extend the existing `company_settings` table
  (`shared/schema/common.ts:159`) with a nullable field (for example a management-report-excluded
  account reference, or a boolean flag) and read it in the predicates, instead of designing a new
  mechanism or registry. It remains an owner decision because it adds a schema column plus a
  backfill, but it should extend `company_settings`, not duplicate it.
- Existing conventions any future rework should defer to: the `company_settings` table
  (`shared/schema/common.ts:159`, per-company config read/written via
  `server/storage/accounting/intercompany.ts`), `shared/companyRatePolicy.ts` (currency/locale
  config), `parentCompanyId` / `linkedCompanyId` on companies/contracts (relationships already in
  data), company-type gating (`supplier_partner`), and `isGoldenCoastCompany` account-subtype
  lookup (the closest "derive from data" precedent).
