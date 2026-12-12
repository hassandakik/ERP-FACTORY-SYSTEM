# Phase 1–3 field acceptance continuation — 2026-12-11

**Verified integration candidate; comprehensive release certification remains open.** This records new evidence rather than repeating the historical mapping pass.

## Exact source and verification
- Incoming main `e885db91d149b47ea16eb69f232a14742d27474d` merged cleanly into qualification branch in `403515ac025cd89d1908c5353ee7c09087d4303a`; 21 changed paths, local and GitHub tree `488b61ba1752574816498fd71d5c114d6044b077`. Full compiler and build passed before the next corrections.
- Final code `8d8a8ba7250020784aef256407253b17c418baa0`, exact tested tree `9f17245ab4678cd51e7988707b6444085e380f52`. At verification, 73 commits ahead and zero behind main.
- PostgreSQL 18 disposable database: all 75 migrations applied; schema verification exit 0 with no catalog drift or unvalidated constraints.
- `npm run check -- --singleThreaded` (bounded Go compiler resources) and `npm run build`: exit 0 on final source.
- Targeted field and regression frontend suite: **32/32 in five files** (barcode/archive 6, Combined Inventory 7, OTW 12, OTW export 3, history/revision all columns 4).
- Additional frontend suite: **91/91 in nine files** (incoming scan UI/continuous gate, shared Excel adapter, transfer keyboard/revision workflows, daybook stock voucher details, factory stock query and export-cost regressions).
- Backend and shared policy suite: **63/63 in 14 files**, including incoming bale-scan policy/bulk import, shared column conditions, loaded filters and Phase 2 adapter, retail stock-count contract, stock header queries, report/revision access and stock valuation.
- Total **186 passing test executions in 28 files** on the final code tree, not a full repository suite. Earlier independent runs are not added to this count.
- Raw SQL checker and inline-role audit: exit 0, no outstanding findings. Production source build and compiler passed. Temporary environment explicitly stopped. No production data, deployment, main merge or CI dispatch.

## Corrections
1. Archived stock group cost visibility: the previous restriction hid the facet but left the value cell and mobile value card rendered. The strengthened restricted-grant regression failed before correction and passed after. Resolved cost permission now controls the desktop/mobile amount display and facet together.
2. Grouped OTW: resolved stock/container cost permission gates grouped amount cells, total display, and monetary facet. Grouped supplier facet uses the actual grouped supplier label; the existing supplier toolbar still matches individual suppliers. The authorized grouped total-cost facet uses raw numeric cost, not formatted currency. Permission identity is part of the filter scope. Existing top-level filtered totals/export behavior is preserved; expanded container filters stay local.
3. Direct field-by-field history/revision tests: all 13 monthly, all six incoming, all five outgoing, and all five immutable revision fields exercised. The outgoing sale rate/value selects the selling values rather than purchase cost. Reset restores original rows, financial footers remain unchanged, redacted monetary facets stay absent, and pending revision editors retain all rows without filter controls.

These changes qualify the client display/facet/workbook boundary; they do not establish that every legacy API independently redacts financial values.

## Phase 3 evidence ledger (original revision-4 IDs)
The historical 567-source mapping backlog was already resolved in the preceding checkpoint. All 28 historical Phase 3 IDs are retained (26 eligible and two previously excluded editing workflows). New tests are linked to exact historical IDs. This table distinguishes direct field evidence from representative coverage, not independent complete device/role sign-off.

| Historical ID(s) | Direct evidence and remaining boundary |
| --- | --- |
| 6c9f4ef174b011, a18dcf3b90c36b | New: all three pending and all three used barcode fields; selection reset, zero-match recovery, filtering before used-list window, no writes. Existing tenant refusal tested. Actual phone action combinations remain unverified. |
| eab059b103a0d4 | New: all six group and seven item controls exercised with original totals. Group count and zero OTW fixtures have equal values, so those particular rules verify availability and retention rather than distinguish two groups. Earlier cost-grant, full export, beyond-preview and six Chromium cases retained as evidence at their tested revisions. |
| 9e574dae8ccfe0 | Applied inventory repair representative coverage; full per-field and export qualification open. |
| c14f94fc2cd9f1 | Opening stock debug scope/representative coverage; full per-field and cost visibility qualification open. |
| 696ee2143f0b1c | New: all six eligible archive fields, actions retained and no writes; restricted costs hidden in facets and rendered values. Browser/role combinations remain. |
| e5573fb6a5abae, 64a02a8ca285d3, fd38a1bf2d0daf | Comparison overall/period/item representative coverage. Mixed quantity/rate/money cells not eligible as a single typed value facet; full projection/role/device verification open. |
| c215a3a5d101d1, 484ffdfeb29b46, f0f4d9d9bd3703, 882c393f0aa123 | Adjustment/period/sales/stock-in completeness and representative filters previously tested; full per-field/export/role verification open. |
| 55d87f7cc4f191, d6cccb5222b8af | Purchase/sale detail representative tests; remaining field, scope, role, and export matrix open. |
| ee35a93d6a60d2, 7957ae12874d96 | Monthly/voucher history representative tests; original chronological balance and opening rows retained. Full per-column and browser/export matrix open. |
| cc86aa4a015a40 | New: all seven grouped OTW fields (including supplier and authorized cost); original top-level filtered totals semantics; restricted display and workbook costs absent. Existing expanded-container shared-state check passed. Full five-field expanded-container/browser matrix open. |
| a694b2f7c533fa | ERP/Properties Stock Query directory and shared Factory in-hand pilot representative/pilot field tests; all route variants not fully certified. |
| 838d9801a5b401 | Transfer list representative coverage; all field/status/grant combinations open. |
| 548756b9a61c94, 6d88021bd448e7 | New: shared immutable revision-line renderer all five fields, scope reset, pending editor exclusion; both parent workflow suites pass. Parent-specific real device and every role combination remain. |
| 6a6917b31bde12 | New: six incoming and five outgoing transaction fields, cost restriction and unchanged footer, correct selling values. Real browser/device and all roles remain. |
| 476c181c91b3f9 | New: all 13 monthly movement fields with unchanged grand total and restricted monetary facets removed. Real browser/device and all roles remain. |
| 3f2efc948d6730, fd1ca4644d4b56 | Stock item directory and location inventory representative scope/header/role coverage; full field and export matrix open. |
| 89bed0a13c8e9c, 75e98282b42810 | Previously approved posting matrix and revision-editor exclusions retained; no new exclusions. |

## Phase 2 milestone disposition
The shared opt-in loaded/server adapter, typed conditions and selection contracts, scope fences, facet size protections, backward-compatible integration, and qualified Factory Stock Query pilot have engineering evidence in the preceding closeout and fresh shared regression tests here. FILTER-007 and FILTER-001 corrective source/test evidence remains recorded in the Phase 2 contract. The original infrastructure/pilot implementation is present; do not treat this as release-wide qualification of every consumer. Keep the release acceptance gate open until the documented scope checks are complete.

## Outstanding gates
- Independent Phase 1 full table/column/mount/permission audit sign-off. Historical paths are resolved but that does not certify all runtime table variants.
- Remaining Phase 3 per-field tests, authorized/restricted role and actual browser/device/export combinations. The nine historical IDs with new field evidence above do not represent full certification of nine surfaces.
- Owner approval of the LAN deployment company. Do not invent a company ID or enable site-wide delegation.
- No full CI or production release. Retain #3815, #3822, #3831 open until the respective acceptance criteria are satisfied.
