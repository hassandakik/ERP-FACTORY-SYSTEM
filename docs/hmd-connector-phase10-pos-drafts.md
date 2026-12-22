# HMD Connector Phase 10: bounded POS drafts

The development-only HMD binding in `server/services/hmdConnector/posDraftBindings.ts` exposes four bounded operations through the connector's closed Phase 10 contracts:

- read one own USD draft at one authorized company location;
- create an own USD draft with one durable client reference;
- update one own draft at an exact revision; and
- delete one exact own draft after separate human approval.

The existing browser routes keep their public behavior. Their persistence functions now also expose caller-transaction variants so the connector security receipt, approval consumption, business mutation and ERP audit commit or roll back together. Drafts remain unposted working records: these bindings do not create a sale, voucher, inventory movement, tender, shift total or accounting entry. A later sale must be independently repriced, planned and authorized through a distinct sale-posting service.

## Enforced boundary

Every call re-reads the active user and exact company role, `mod_pos` and `page_pos` permissions, current individual overrides, enforced Permissions V2 `retail.pos` decisions, live location ownership and any assigned-location restriction. POS-terminal users require a matching `user_locations` assignment. Writes deny View Only, Create Only and POS view-only roles. Draft reads, edits and deletion require the actor to own the record; delegated drafts are not part of this first slice. Items must be active, undeleted stock records in the same company. Legacy or non-USD draft currency shapes fail closed.

Create uses an advisory transaction lock plus its audited logical source key to prevent duplicate client references across different connector idempotency keys. Update and delete lock the draft, recompute the exact revision and compare the approved plan before using the canonical caller-transaction storage functions. All mutations independently read back the stored record and assert unchanged scoped stock and company ledger digests. ERP audit records are written in the same transaction. Deletion additionally requires the connector's actor-bound preview and an independently authenticated, currently authorized approver.

## Qualification evidence

`tests/hmd-connector-pos-draft.database.test.ts` runs through the public MCP registry and security operation service on newly migrated disposable PostgreSQL 18 with synthetic fixtures. It proves:

- company and location isolation, own-record scope, legacy role/permission revocation and an enforced V2 edit denial;
- ordinary create/update replay behavior and duplicate natural-source refusal;
- concurrent same-revision update with exactly one winner;
- actor-bound exact deletion approval and altered-plan refusal;
- no stock, voucher or voucher-entry change across the lifecycle;
- ERP business audit readback without duplicate work; and
- rollback of the draft, audit and connector receipt after a forced audit failure, followed by a successful retry.

The focused run passed 2/2 database cases; the existing POS-draft currency suite and the new database suite passed 5/5 together. This is not Phase 10 acceptance: sale posting/return, stock-count finalization, delegated drafts, non-USD drafts and the other remaining-module contracts are still unbound or incomplete. Production registration, migration, deployment and publication remain disabled.
