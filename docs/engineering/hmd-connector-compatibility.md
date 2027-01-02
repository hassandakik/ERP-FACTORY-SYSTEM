# HMD connector compatibility

This is a CI-only static compatibility gate. It pins the connector's reviewed source inventory and checks ERP route, page and permission source hashes plus the exact reviewed route deltas. It consumes JSON data only and does not execute external connector code, start the ERP, grant permissions, or connect to a database. The aggregate required PR context must fail if this job fails. For changes affecting the pinned source inventory, update the connector first, verify its evidence, then update the immutable pin in this repository. An unrelated ratchet section may change without a new pin; the route delta section must still reconcile exactly. Changes to handler business semantics not covered by the hashes require the separate per-operation contract review and tests. A green static gate is not permission or production certification. No deployment or runtime setting is modified by this PR.

### Excel-linked offload correction (2026-12-22)

The privileged ERP offload screen's existing receiving-company `toggle-optional`
route now admits a narrow permanent reversal for an Excel-imported Inventory/GIT
receipt with zero local charges, zero per-item settlement variance, exact stock
post-images and no subsequent inventory use, sale, cost revision or re-date.
The original date must remain open. Pure status-only suspend/restore pairs are
allowed; the original receipt, supplier purchase and cash history remain
immutable. Existing paired PO edits and the normal receiving route are reused.
Non-tool exclusion: this interactive correction is not exposed by the HMD
connector. The connector's independently contracted historical receipt reversal
still uses the original v1 verifier defaults and committed historical lifecycle
authority. No route registration, permission declaration, connector API
operation or pin changes are required; no connector tool is activated.

### Factory Intelligence (2026-12-23)

The ten Factory Intelligence features add routes under `/api/factory/intelligence-suite`, ten page permissions
and one settings page. Non-tool exclusion: none of them is exposed by the HMD connector. The report routes hold
owner-level cost and profit figures behind per-company switches, and the write routes store only analytical
settings, layouts, scenarios, targets, reviews and counts. No existing route, permission or business operation
changed, so no connector operation changes. The connector records the 18 routes in
`audit/factory-intelligence-exclusions.json` (connector PR #12) and this repository pins that commit. The check
removes exactly those routes, requires the previously reviewed manifest bytes, and accepts only the exact reviewed
bytes of the two page-registration sources that changed. A connector tool for these reports would need its own
contract, permission mapping and tests first.

### Initial historical carrier freight (2026-12-24)

The existing interactive linked PO editor admits a distinct, transaction-bound
source Owner/Developer operation for the first positive unpaid carrier freight
on a verified committed, unreceived historical Properties-to-Lubumbashi trade.
The operation requires a zero prior freight amount, one eligible source liability,
unchanged goods and other charges, matching current open dates and the
canonical historical version-3 voucher/revision reconciliation. No generic
historical editing right or connector workflow is enabled. Non-tool exclusion:
this is the Owner/Developer ERP screen only; the connector's existing operations,
route declarations and permissions are unchanged and no connector tool can call
this historical edit. The public ERP route and existing input contract are
unchanged; no connector pin or manifest hash changes are necessary.

### Additional historical carrier freight (2026-12-24)

The existing linked PO editor can request `additionalCarrierFreight: true` for
a positive increment to an existing verified Properties carrier liability.
The transaction-bound grant is limited to source Owner/Developer access,
the committed historical conversion on its original database, an enrolled
unreceived company pair, unchanged goods/other charges/payer, and current open
business dates in both companies. Both v2 migrated-creditor and v3 effective
creditor chains are checked before and after posting. The old locked-Lubumbashi
and initial-freight operations are unchanged. The optional input is additive;
no route registration or permission declaration changes. Non-tool exclusion:
this interactive historical correction remains outside connector operations;
no workflow, authorization, pinned route inventory or tool is enabled.

### ERP Create page retired (2026-12-27)

ERP master data is created on the page that lists it: suppliers, ledger accounts, stock groups, locations,
employees and stock items. The `/create` route stays registered with its existing permission and sends the user to
Accounts, so the pinned route table and the `erp.accounting.create` page permission are unchanged. The new dialogs
call the existing create endpoints with the existing permissions. Non-tool exclusion: the connector records
`erp.accounting.create:create` as a disabled action with no route and enables no tool for this page, so no connector
operation or pin changes.

### Files sent in staff chat (2026-12-27)

`GET /api/chat/attachments/:id` opens a file sent in staff chat. Non-tool exclusion: the file is private to the two
members of staff in the chat, and the ERP gives it only to its sender or receiver, so no connector operation uses it.
The connector records the route in `audit/chat-attachment-exclusion.json` and this repository pins that commit. The
check removes exactly this row and requires the previously reviewed manifest bytes.

### Removed POS temporary PDF route (2026-12-27)

`GET /api/pos/temp-pdf/:id` handed out PDFs kept in one server's memory. Nothing stored a file there any more, so the
route and its store are gone. No connector operation used it. The connector records the removal in
`audit/pos-temp-pdf-removal.json` and this repository pins that commit. The check puts exactly this route back and
requires the previously reviewed bytes of both route manifests.

### Location inventory company comparison (2026-12-28)

Non-tool exclusion. The interactive company selector uses an opt-in, quantity-only
profile on the existing inventory read. Its secondary company must independently
pass membership, ERP type, inventory permission and location checks. The connector
does not request this profile or accept a comparison target. No connector tool,
route registration, page grant, default inventory response or write operation changes.

### Factory label artwork company (2026-12-29)

`GET /labels/hmd-:slug.jpg` serves the private artwork printed on bale labels. #4395 reads it from the pinned Factory
company, like the label data, instead of the active company. No connector operation uses it. The connector records the
change in `audit/label-artwork-company.json` and this repository pins that commit. The check undoes exactly this one
value and requires the previously reviewed bytes of the access manifest.

### Global Ledger display order (2026-12-29)

Reviewed non-tool exclusion for #4417. The optional `placement` on `PATCH /api/global-ledger/pins`
and optional pin `position` on GET only control the shared display order. Placement uses a visible
anchor and initial list from the interactive ledger. Existing group moves without placement still work.
The connector does not need a drag operation or a new permission. Account access, balances and
transaction data remain unchanged. Coverage lives in the Global Ledger policy and UI tests.

### Connector 0.40.2 (2026-12-30)

The connector's consent page now works in real browsers, so the test service no longer rewrites its headers. No route,
permission, operation or audit evidence changed. The pin moves to the connector commit that carries this release, and
the 26 actions the ERP has no function for are recorded there as excluded from the first release in
`audit/release-exclusions.json`. The full PostgreSQL 18 matrix passed on this version. No connector tool is activated.

### Global developer system-offline control (2026-12-30)

Interactive emergency access control only. The status and Developer-only mutation
are browser UI endpoints, not HMD connector operations. No connector tool may
activate or extend the global access pause. While active, all non-Developer
interactive ERP traffic is temporarily refused; existing role and tenant checks
remain unchanged. No production setting is activated by this change.

### Factory Attendance Devices settings (2026-12-31)

Existing attendance management and human-reviewed machine attendance cards are
also reachable from the regular Factory Settings section. No page route,
API, permission declaration, company scope, device enablement or tool contract
changes. Terminal provisioning and attendance review remain browser-only,
under the existing attendance exclusions in the pinned connector audit.
The worker and employee editors reuse the same privileged device mapping API.
Authenticated terminal directory metadata (PIN and display name only) stays
within the existing attendance exclusion; no connector access or payroll approval change.

### Read-only connector on the live ERP (2026-12-30)

The live ERP can serve the connector's look-ups to people an administrator has named. See
[hmd-connector-live.md](../hmd-connector-live.md) for the owner's decisions, the stop switch and the rollback. The three
routes behind Settings, AI assistant (`GET /api/admin/ai-connector` and the `switch` and `access` posts) are a reviewed
non-tool exclusion: an AI must never be able to open or widen its own access. The connector records them in
`audit/connector-administration-exclusion.json` and this repository pins that commit. The check removes exactly these
rows and requires the previously reviewed bytes of the access manifest. No other route, permission or page changed. The
live tools reuse the reviewed read operations and add none that writes, previews or exports.

### Split voucher plans (2026-12-31)

The three split voucher planning routes are a non-tool exclusion. A signed-in Administrator or Developer can create, list and cancel monthly schedules within the selected company and existing accounting permissions. A plan may post a payment now and journals later, so no connector tool is exposed or activated. The connector review records the exact three manifest entries and preserves the prior audit bytes when removed. Any AI activation would require a separate approval-bound financial contract and qualification.

### Stock Summary & Profitability (2026-12-31)

The page adds three read-only routes under `/api/reports/stock-summary-profitability`: the choices, the report and the
lines behind an amount. Non-tool exclusion: the report reads several ERP companies at once, each only where the signed-in
user may see its cost and profit, and it shows checks and notes that say which figures accounting does not confirm. A
connector tool would need its own contract that carries those checks with the figures. No existing route, permission or
business operation changed. The connector records the routes in `audit/stock-summary-exclusion.json` and this
repository pins that commit. The check removes exactly these routes, requires the previously reviewed bytes of both
route manifests, and accepts only the exact reviewed bytes of the two page-registration sources that changed.

### POS sales of a reversed container offload (2027-01-01)

Reversing a Trading container's offload (`POST /api/containers/:id/reverse-offload`) now makes the POS sales of that
container's stock optional, and the next offload of the container posts them again at the new cost. No route,
permission, page or company scope changed; the two existing routes only add counts to their replies (`heldSales`,
`restoredSales`). Non-tool exclusion: no connector tool reverses an offload with this effect, and the connector's own
reversal keeps its reviewed behaviour and holds no sales. A connector offload runs the same lifecycle as the screen, so
it would post held sales again; its exact stock read-back then differs from the plan and the tool fails closed without
committing. Exposing either effect to an AI needs its own approval-bound contract and qualification.

Deleting a container is refused with `409 CONTAINER_HAS_HELD_POS_SALES` while such sales still wait for its next
offload, on every path that removes a container. The connector's purchasing delete only removes a container that was
never offloaded, which holds no such sales, and it fails closed on any refusal, so its contract is unchanged.

### Till sales of a reversed Golden Coast offload (2027-01-02)

Reversing a Golden Coast (Supplier Partner) container's offload (`POST /api/sp/offloads/:id/reverse`) now makes the till
sales of that container's stock optional and retires their cash settlement in Golden Coast and in the parent company.
The next offload of the container (`POST /api/sp/golden-coast/phase8/offload`) posts the sales and the same settlement
again at the new cost. No route, permission or page changed; the two routes only add counts to their replies
(`heldSales`, `restoredSales`), and the reversal adds one refusal, `409 GC_OFFLOAD_STOCK_HELD_BY_POSTED_SALES`, when a
sale it could not change still holds stock the container must give back. Both routes may now write in the parent
company on their own: the parent is the company's `parent_company_id` and the user must be a member of it, as for a
till request that names the parent. Non-tool exclusion: the connector has no Supplier Partner offload, reversal or till
operation, so no contract, service or permission changes. Exposing either effect to an AI needs its own
approval-bound contract and qualification.

### Pending production bales

The human-facing FIN workflow is intentionally excluded from HMD connector tool activation pending a separate reviewed contract. GET and POST /api/factory/stock-entry/pending are session-authorized under the existing Stock Entry page and operational location checks. The ordinary stock entry request schema is unchanged. The FIN lookup is a human-facing extension of the existing Bale Explorer read. No AI capability or connector permission is widened. The pinned external audit must be refreshed and reviewed before this workflow is qualified for release.
