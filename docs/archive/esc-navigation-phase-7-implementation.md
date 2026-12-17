# ESC navigation — Phase 7 implementation record

**Scope:** recovery of independent horizontal scroll regions after a workspace visit is evicted and rebuilt, including RTL/LTR, plus offline ledger continuity and one-time reconciliation after reconnect.

## Implementation carried forward

The shared navigation engine already stores scroll snapshots per history entry through `captureWorkspaceScroll` and restores them through `restoreWorkspaceScroll`. Snapshots are keyed independently for the main workspace, labelled report strips, and table regions; each carries its own horizontal and vertical offsets. Stable row anchors allow a virtualized ledger/table to materialize at the saved pixel offset and then refine to the same visible record.

The workspace refresh hook tracks populated inactive queries in the active company scope. Successful writes invalidate only matching inactive cached reads. When an observer returns, the hook refreshes an invalidated populated query once, provided the company identity is unchanged, the query is enabled/non-static, no request is already running, and no newer response has already populated the cache.

The existing offline ledger regression covers retaining cached rows and totals while offline, then refreshing both once on reconnect. It uses the application's configured query defaults with automatic reconnect refetch disabled, so the workspace hook owns the reconciliation.

## Phase 7 additions on this branch

- Added a combined regression in `client/src/lib/workspace-scroll-snapshot.test.ts` that captures two separately labelled horizontal report regions plus a vertically and horizontally scrolled ledger table.
- The test rebuilds the DOM tree and restores independent offsets for an LTR report strip, an RTL report strip, and the ledger table, including the original negative RTL `scrollLeft` value.
- Existing `client/src/lib/workspace-row-position.test.ts` coverage checks the 281 px independent-strip reset in both positive and negative scroll directions and row-anchor recovery after a refreshed row is replaced.
- Existing `client/src/app/workspace-refresh.test.tsx` coverage checks cached ledger rows remain visible offline and the edited ledger rows/totals reconcile once after reconnect; it also covers duplicate invalidations, pending reads, pre-save response races, company-scope changes, and already-patched responses.

## Boundaries

- No accounting, stock, ledger, voucher, production, retail or POS business logic is changed by this phase.
- No production data, company balances, offline mutation queues or IndexedDB records are changed.
- No CI, test runner, browser, authenticated runtime or physical-device verification was run for this follow-up, at the owner's request.
- This is an implementation record, not a claim that the new regression or release readiness has been certified.
