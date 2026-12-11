# Phase 6 — Final engineering certification and release gate

**Branch:** `audit/phase-1-engineering-baseline-20261123` (same PR #3418, still draft). **No merge into main, no Render deploy, no production database access.**

## Objective

Professional review requires evidence for the *identical complete commit* rather than a mixture of green runs from older revisions. It must block completion if accounting, stock, tenant isolation or data integrity remains uncertified, even when unit tests pass.

## Committed deliverables

- `scripts/verify-engineering-phase6.mjs` is a read-only, fail-closed release-evidence assessment. It requires exactly matching branch, complete 40-hex SHA, draft/unmerged PR, no production operation, and success on the same SHA for Phase 1, Phase 2, Phase 3, Phase 4, Phase 5, PR Checks, Security, Phase Contracts, Native Builds and E2E.
- Independent requirements: Phase 5 disposable-database integration pass, zero unresolved *high-severity reviewed* query candidates, verified representative SQL plans, and accounting+stock contract verification. These cannot be inferred from a source scan.
- `tests/engineering-phase6.node.test.mjs` covers success evidence, missing/queued/failing and stale SHA checks, and mandatory data/production safety conditions.
- `.github/workflows/engineering-phase6.yml` runs syntax and gate tests in GitHub Actions on the existing audit branch. **Passing this workflow validates the release-gate software, not release readiness itself.**
- Usage: `node scripts/verify-engineering-phase6.mjs --sha=<HEAD_SHA> --evidence=<locally-curated-json>`. The external evidence is not trusted blindly: GitHub status and DB attestation need to be verified independently before use.

## Known blockers when Phase 6 started

At initial Phase 6 investigation, PR #3418 head was `aaa4b3dcdd13e9b5ac714dbe54a09daca06e330f`. All mandatory checks for that SHA were **queued or pending**, except Bots (skipped). Previous Phase 4 success on an older SHA does **not** mean the newest Phase 5 modifications are green.

Phase 5's strict query-risk classifier previously failed with 82 high-severity *heuristic* possible N+1 findings and only five current matching reviewed finding IDs, before subsequent targeted batching and source-specific classifications. Actual number of unresolved findings requires rerunning the strict validator on the latest SHA. Several candidates are intentionally ordered row locks or idempotent repair operations; they must not be silently eliminated or classified as optimizations without evidence. No fresh disposable-DB EXPLAIN/ANALYZE evidence exists for the new batch reads.

Also open:
- Phase 2 integration certification for multi-company accounting, voucher reversal, stock races and dispatch posting against disposable PostgreSQL.
- Phase 3: route overlap baseline protects against growth but does not prove 52 repeated paths can be consolidated safely.
- Phase 4: five-key query factory refactor and tests passed on its own prior exact SHA, but full frontend UX, auth/company switching and refresh-loop behavior are not fully certified.
- Phase 5: latest query batching and payroll response code require updated TS/test and DB integration evidence, and strict high-severity query-review backlog.

## Exit criteria

Only call **Phase 6 fully done** when every required check and independent database/business certification is complete at the exact latest SHA, a complete evidence object passes the Phase 6 gate, and the engineer reviews underlying result provenance. Leave the PR draft until these are met; no force merge, branch replacement, accounting or schema changes for a green cosmetic status.

**Current status: NOT CERTIFIED.** This phase creates the reproducible safety gate and a clear list of what remains; it is not a claim of total ERP quality or production readiness.
