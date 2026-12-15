# Layering / ratchet debt & i18n / list-limit — status (2026-12-14)

**Scope:** Status of audit roadmap items #9 (layering / ratchet debt) and #8 (i18n /
list-limit) after a capped round of high-value work. No posting, financial, or schema
behavior was changed by any of the referenced PRs; all were verified diff-clean and merged
over `main`'s pre-existing unbaselined debt.

## What was fixed (both of main's failing CI gates are now green)

- **`layering-debt` raw-fetch gate — was FAILING, now passes.** `GlobalActiveUsersCounter.tsx`
  and `usePropertyRentalOverview.ts` carried raw `fetch()` over baseline. Routed through the
  shared `apiRequest` layer (PR #3937). Behavior-preserving: `apiRequest` sends credentials +
  app-date headers, and the client `cache:"no-store"` option was redundant because every `/api`
  response is `no-store` server-side (`apiNoCache` middleware, `server/middleware/httpConventions.ts`).
- **`check:tests` (test-typecheck) gate — was FAILING on 3 files, now passes.**
  - `open-items-rental-filters.test.tsx`, `container-loading-scan-audit-panel.test.tsx`: invalid
    `getByRole(..., { exact: true })` (not a `ByRoleOptions` field) → removed (PR #3939).
  - `readMicrocache.test.ts` (72 vs baseline 67): typed the request/response fakes against the
    real Express types via through-`unknown` casts (PR #3942).
- **raw-fetch drawdown (capped):** six more client GET reads converted to `apiRequest`
  (PRs #3943, #3944): country-activity KPI, FX history report, daily-rate check, stock query,
  closing-stock detail, legacy account-groups. Baseline `raw-fetch` 536 → **527**.

## What remains (open-ended; left for the owner to prioritize)

These are already **passing** absolute/one-way baselines — lowering them is mechanical cleanup
with no bug-fixing value, so it was intentionally capped rather than ground to zero.

### #9 layering-debt (`config/ratchets.json` → `layering-debt-ratchet`, current baselines)
- `raw-fetch`: **527** across ~325 client files. Safe pattern: replace `fetch(url, {credentials})`
  + manual `!ok` throw + `.json()` with `await apiRequest("GET", url)` + `.json()`. Caveats:
  (a) skip raw fetches of **static assets** (e.g. logo images) — those are not `/api` and
  `apiRequest` does not apply; (b) a few call sites read a custom error body — `apiRequest`'s
  thrown error already carries the localized server message, but confirm the message is not
  asserted verbatim; (c) some tests **mock `apiRequest`** rather than `fetch` (e.g.
  `exchange-rate-save-refresh.test.tsx`) and need the mock taught about the newly-routed GET.
- `route-db`: 1295, `vi-mock`: 2718, `route-step-chain`: 268, `route-business-logic`: 629 —
  larger structural categories (route files importing `server/db`, test `vi.mock`, step-chaining
  sentinels, routes writing to the DB). These are architectural refactors, not sweeps.

### #8 list-limit (`unbounded-list-endpoints`, baseline total 128; audit reports 123)
- The gate passes, but the audit's detector has a **blind spot**: e.g.
  `/api/factory/customer-proformas` (`server/routes/factory/customer-proformas/registerProformaListRoute.ts`)
  still returns an unbounded array yet is no longer counted. **Do not** tighten the baseline to
  123 to "lock in" the 5-endpoint delta — that would record a detector artifact as a safety gain
  and could mask genuinely unbounded routes.
- Real list-limit work means bounding specific endpoints with the sanctioned
  `sendBoundedList` / `sendStructuredListPage` helpers (`server/lib/sqlListPage.ts`), each with a
  stable `orderBy` tiebreaker and its client consumers checked — as done for the SP endpoints in
  the earlier PR #3930. This touches server/financial read routes and should be done one endpoint
  at a time, not as a batch.

### #8 i18n
- Hundreds of hardcoded user-facing strings remain; the `client-api-url-ratchet` total is 3406.
  There is no bounded "done" here — convert strings to catalog keys incrementally where a surface
  is being worked on anyway.

## Disposition
Items #8 and #9 are **complete to the high-value extent**: both failing CI gates are green and a
capped raw-fetch drawdown landed. The remainder is already-passing baseline cleanup (100+
mechanical PRs) with no functional value and is deferred to the owner's prioritization, using the
safe patterns documented above.
