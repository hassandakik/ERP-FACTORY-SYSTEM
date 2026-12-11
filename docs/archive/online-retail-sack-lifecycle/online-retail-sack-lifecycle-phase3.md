# Online Retail sack lifecycle — Phase 3

**Status: source implementation committed; full verification pending.**
Do not merge or deploy this feature branch. Phase 4 was not started in this
focused pass, and no production data or financial configuration changed.

## Implemented

- Sack Management opens a saved draft or financially confirmed pending sack
  and displays its persistent contents, row and physical-piece totals, original
  sack cost and a six-decimal USD average per piece.
- Manual entry: item name, category, brand, size, color, quantity, selling price,
  optional SKU, barcode, description and company-owned item photos. Existing
  rows can be edited or removed. Saved rows are searchable and paginated.
- The existing supplier XLSX/CSV reader and downloadable template are reused.
  Cost Price is ignored for sacks; the original confirmed sack value is the
  sole cost basis. Preview shows file row errors before append.
- Multiple uploads append rather than replace earlier rows. Each import allows
  the existing 5,000-row batch limit; a sack can hold up to 50,000 distinct
  rows with quantities up to 100,000 pieces per row. Identical variants are
  consolidated by explicitly editing the existing quantity rather than silently
  importing a duplicate. This is a practical safety cap, not a physical-piece
  limit. Existing ordinary supplier imports retain their 5,000-row limit.
- Server assigns permanent monotonic row identities; deleted row identities are
  never reused. Request fingerprint, file digest and normalized row digest
  prevent replays and repeated imports. Stale edits are refused. Requests are
  serialized using the existing Retail receipt lock and row lock.
- Every content mutation stores an audit operation with actor and request identity.
  Catalog preview is read-only and checks all current sack rows against existing
  variants. Uploaded image IDs, MIME, size, signature and company ownership are
  validated; submission revalidates media.
- A draft may be pre-registered before financial confirmation; its contents
  survive promotion to Pending. Contents editing does not create products,
  stock, barcodes, payable or journals. The earlier confirmation gate stays
  disabled by default.
- One authenticated, company-scoped API endpoint plus route/access manifests:
  POST /api/retail/sack-intake/:id/contents. Existing Phase 2 unrestricted
  administrator/import-permission boundary applies.

## Verification performed

The committed Node item-planner tests passed locally: **2 passed, 0 failed**.
Git blob hashes for exact tested copies:
- a0b731d2389e6ccee33db699f5065902e1ffe155 (planner)
- 8cb01745d0483f459aef475bd737e2fccad38e13 (test)
Cases cover immutable append/edit/remove identities, failure on invalid
identities and accumulation of 10,000 rows across two 5,000-row uploads.

18 static source consistency checks passed, including matching route manifest
counts (2559), company access, strict validation, receipt locks, idempotency,
duplicate file detection, absence of financial or inventory writes on item
save, canonical cost ownership, confirmation preserving contents, Excel reuse,
photo handling and larger accumulated catalog batch compatibility.

## Verification outstanding

Committed tests/retail-sack-contents-db.test.ts for:
- strict input validation, replay and stale version rejection;
- a USD 200 sack with 150 manually entered plus 50 imported pieces;
- duplicate file digest and equivalent content rejection;
- catalog conflict and missing/cross-company photo refusal;
- pre-confirmation contents surviving confirmation;
- item editing/removal, nonrecycled identities and unchanged original supplier
  credit of USD 200; no sellable stock, variants or additional voucher;
- foreign company refusal.

The PostgreSQL tests, full typecheck, browser workflow, existing supplier-import
regression suite and application build have not been executed. Earlier GitHub
Actions runs failed at startup with no jobs. Do not enable the financial
confirmation flag or activate stock submission on the strength of the isolated
planner tests. Phase 4 and later stock/accounting integration remain subject to
their own acceptance tests.
