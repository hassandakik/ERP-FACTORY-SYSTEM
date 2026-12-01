# Phase 4 — Frontend Maintainability and Query Safety

**Scope:** bounded, behavior-preserving React Query simplification and measured frontend hotspots. **No financial, inventory, user-role, server, schema, or production behavior changes.**

## Verified design constraints

The existing `client/src/lib/queryKeys.ts` defines shared key factories; its tests in `tests/ui/queryKeys.test.ts` already enforce URL-first keys, company separation, filter normalization, and reference-key compatibility. This should remain the frontend's canonical mechanism; adding a second cache abstraction would increase complexity.

The front-end also includes a global `fetch` interceptor in `client/src/lib/queryClient.ts` that handles CSRF, company transitions, Factory access, and response scoping. Individual `fetch(...)` calls cannot be mechanically replaced without characterizing those semantics. A source comment in `vitest.config.frontend.ts` describes historical whole-frontend coverage as 5.8% of lines; this is a **documented historical observation**, not a measured claim for this branch.

## Actual code change

Refactored these five key factories in `client/src/lib/queryKeys.ts` to delegate the same array construction to one private `filteredCompanyListKey`:

- Factory bales
- Factory stock allocation
- Factory daybook
- Factory stock-entry history
- Inventory list

Before/after contract is preserved: `[realUrl, companyId, normalizeFilters(filters)]` with the same three entries, the same normalized filters, and the same `as const` readonly key type. The company is **not inserted into the URL**. Existing consumers therefore share the same cache identity.

Extended `tests/ui/queryKeys.test.ts` to explicitly assert identical keys for all five endpoints, proper separation of different companies, retention of meaningful `false`/`0` filter values, discarded empty fields, and input immutability.

## Structural audit tooling

`scripts/audit-frontend-surface.mjs` provides a read-only, Git-tracked frontend census of TS/TSX file counts, line ranges and textual matches for component state hooks, raw `fetch`, timeouts/intervals, storage use, query hooks, and invalidation calls, ranking review hotspots. This scan is **not a security analysis**: counts may include strings/comments, and raw `fetch` is already intercepted centrally.

The dedicated `.github/workflows/engineering-phase4.yml` installs locked dependencies, runs the existing query-key Vitest suite, runs TypeScript without emitting files, and uploads the frontend census artifact.

## Before claiming Phase 4 complete

1. Verify the **latest branch SHA**, not an older superseded CI run, for the dedicated Phase 4 workflow.
2. Verify the `queryKeys` unit test suite and application typecheck passed. Inspect logs and fix any regressions on the same branch.
3. Run/check frontend source audit and record actual metrics from its artifact.
4. Confirm diff does not affect backend, accounting, stock, migrations, permissions, or production.
5. Treat company-transition UI flows, timeout/visibility refresh behavior, duplicate frontend page state, and large component refactors as subsequent bounded improvements requiring their own tests.

**Completion criteria:** the scoped query-key consolidation and census have valid, passing CI evidence; this does not certify full frontend UX or performance.
