# Browser offline Phase 5

This development branch starts from the Phase 4 saved workspace at `206d47e0`.
It leaves the production flags and deployment unchanged. The browser feature
flag remains off. Delivery also requires the existing server setting
`OFFLINE_BROWSER_SYNC_ENABLED=1`. No database migration is included.

## When a connection is lost

A user already working in a verified ERP company can capture supported new
entries after preparing and unlocking the encrypted data in that tab. A fresh
offline restart still opens the separate read-only viewer. Its passphrase gives
no authority to submit transactions. Loading the regular ERP interface after
an offline restart and preloading the complete release remain Phase 4 work.

| New entry | What the browser can save | Cases that need a connection |
| --- | --- | --- |
| Payment or receipt | A single-company voucher with account IDs, date, amount lines and notes | Paired transfers, wallet payments, special supplier workflows and separate line or account narrations |
| Standard Journal | Active, exactly balanced USD ledger entries for Admin/Developer; server rechecks ordinary active accounts and exact posted lines | Foreign currency, optional, party, hidden, linked and special ledger workflows |
| Quick adjustment | One item, location, direction and positive quantity | Corrections to existing records |
| Transfer | One transfer with its effective date, source locations, destination and lines | Imports, revisions and transfers attached to an existing voucher |
| Stock item | A standard item with its group, unit and supported opening fields | Additional side effects such as alias imports |
| ERP POS sale | An eligible sale with an explicit payment account, location and preserved cart ID | Shift-linked sales, partner companies, separate retail workflows and unsupported tender combinations |

The browser rejects unsupported fields before saving. The same input rules apply
to browser submissions on the server, in addition to the posting handler.
New entries require a valid assignment and eligible role. The client limits
cashier actions to the prepared location and applicable payment account. The
server reads current assignments, till mappings and applicable date restrictions.
A user who needs an online approval must reconnect.

## Following a saved entry

1. A local save shows a short reference and pending status. It does not issue
   a receipt, send a message, alter server stock or add a posted voucher row.
2. Open the offline panel to review a saved entry. Unlock the company before
   viewing details. Where editing is permitted, save corrected amounts, quantities,
   supported rates or notes using the original reference. A stale tab cannot
   replace a newer edit, claim or receipt.
3. On reconnection the client checks the signed-in identity and company and
   reuses the original operation ID. Operations in each stream wait behind
   an unresolved earlier entry. The panel allows pausing and resuming delivery.
4. A matching server receipt links the operation to the committed record. A
   committed receipt must have a real calendar business date and a positive
   cloud reference; a discard receipt must have neither. A
   missing or mismatched acknowledgement is held for review. Retry the original
   entry instead of entering it again. Server-approved conflict codes can be
   requested by an Admin or Developer. The server checks the role again.
5. A discard never reverses a posting. If a sale committed before its receipt
   was saved, retry the original sale so the server can compare its details.
   If the discard itself loses its acknowledgement, retry discard.

## Storage and compatibility

New entries use a non-extractable device key for authenticated encryption.
The authenticated fields include the owner, company, device, reference, kind,
stream, timestamps and keyed input fingerprint. Status, references, operation
type and timestamps remain visible locally. The device key and the passphrase
used for prepared reads serve different purposes. Existing browser entries
without authenticated metadata are held for recovery. A confirmed recovery
export contains plaintext and requires private handling.

The browser submit and shared discard requests require the expected user,
company and operation ID headers. Deploy the matching PC client before using
the updated discard endpoint. Older clients missing the headers will be refused.
The separate PC apply route keeps its existing envelope handling.

## Validation outstanding

Regression cases are included but were not run for this development increment.
Before rollout, exercise two tabs, a company switch, a locked device, revoked
permissions, dropped responses, expired leases and a browser restart. In an
isolated PostgreSQL database, reconcile payments and receipts to both sides of
the ledger, transfers to both locations, sales to inventory and the payment
account, and retries to the original receipt. Rehearse the existing schema
prerequisites and PC compatibility. No browser, database, CI or deployment
acceptance is claimed here.

## Phase 5 continuation

Standard browser Journal entries use the existing transactional journal handler and the same immutable receipt stream as payments. The browser does not receive desktop envelope authority. Strict input accepts only positive cent amounts, equal debit and credit sums, USD, ordinary ledger accounts and active entries. Server delivery rechecks Admin/Developer authority, visible active ordinary accounts and the entire posted line multiset; a special chart of accounts or mismatched posting cannot commit a browser receipt. PC envelope and posting policy remain unchanged. New journal entries are kept in the queue, never injected into posted balances. Tests are authored but not executed. Container offload, PO import, factory production/dispatch/payroll and Properties rental mutations still require separate browser-specific capture and apply policies.

### Complex receipts: explicit offline draft

Ordinary OTW container dialogs gain an encrypted manual draft for destination, date, duties, transport and additional charges. A draft is not a receiving event and has no cloud delivery route. Reopen the same container and explicitly restore the saved inputs, then reconnect and use the normal Offload action. Before a saved draft is posted, the client obtains a live container detail and checks ownership, OTW status and absence of linked trade. The existing server preflight, linked receipt guards and atomic lifecycle remain authoritative. Linked/partner receipts, corrections and reversals are not admitted to this draft path. An ambiguous online submission must be checked against current container status before resubmission. The new IndexedDB table is independent of all automatic replay queues; no PostgreSQL migration.

### Manual PO import review drafts

After parsing an ERP PO spreadsheet while connected, an authorized ERP Admin/Developer with a verified, unlocked offline vault can explicitly save the parsed preview and current import selections as an encrypted local draft. Restore does not restore validation results; import always revalidates the exact payload live before the regular import endpoint is called. With offline mode enabled, legacy company-only plaintext session previews are not automatically read or written. New spreadsheet parsing, supplier/stock mapping, exchange-rate approval and posting still require a live connection. The draft is never a queued PO, and never alters inventory or balances by itself. No auto-resume of a paused parse, validation or import is permitted by the offline-mode mutation options. Draft removal after success targets the tracked revision only.

### First-time ordinary ERP browser receiving

The receiving queue now supports an explicitly prepared, first-time USD receipt against existing supplier-paid purchase orders, for Admin/Developer in a verified unlocked ERP company. The existing container-detail response carries a server-computed fingerprint of the actual container, PO identities, purchase prices, quantities, totals, and charge records. Browser capture uses the existing immutable encrypted outbox and a local-only signature; no raw browser request is accepted as a PC envelope. The server rechecks the fingerprint under the same advisory lock as live offloading and holds changed, linked, already offloaded or unsupported receipts without override. The normal atomic receiving engine posts inventory and accounting and the browser verifies the resulting offload header and item quantities before committing the receipt. Unprepared, foreign-currency, non-supplier freight, linked and correction cases remain live-only; the manual draft is retained as an alternative for ordinary receipts. No changes to PC/LAN quantity-only digest semantics. No tests run or activation/deployment in this increment.

### Factory browser scanning

Daily production verification and dispatch truck bale scans can be captured from a prepared, same-company Factory/Factory v2 screen, for verified Admin/Developer accounts. The typed browser scan path accepts only these two operations; PC factory envelopes and the general PC row-diff replay handler are never accepted as raw browser authority. Daily scans bind an existing bale ID, production date, reference and company. Dispatch scans bind the prepared batch/ride/customer/proforma fingerprint; server replay locks the batch, ride, proforma lines and bale, then invokes the existing route under the receipt transaction and verifies the actual inserted scan and reservation. Duplicate, changed, closed, deleted or unavailable targets are held, with no browser override. Pending scans are not counted as verified or reserved; closing a truck from the scan screen requires a connection and the user's local Factory scan queue to be resolved. This does not certify all dispatch close paths, other devices, payroll, production creation, factory edits, linked receipts or Properties transactions. Tests are authored, not executed.

### New customer and supplier accounts

The ordinary ERP customer creation dialog and Accounting Create supplier form can queue new company-owned parties with a zero opening balance. Admin/Developer access, a verified unlocked scope and strict input are required. Names and supported contact details are encrypted locally; a queued record is not inserted into live pickers or balances. The existing central customer/supplier create services, audit and scoped record mappings are reused. Cloud-generated IDs and codes are verified with the actual zero-opening customer ledger or supplier row before the receipt commits. Possible name/phone duplicates are held without a browser override or merge option. Explicit existing-ledger links, supplier stock-group mappings, nonzero openings, edits and deletions remain outside this creation path. The desktop envelope and replay policies are unchanged. No tests or CI executed.

### Properties warehouse rental receipts

A browser-only receipt kind is added without expanding the LAN/PC protocol. An authorized Admin/Developer can queue a receipt against a prepared, active, standalone USD Properties warehouse lease and the company's existing dedicated rent cashbox. The detail response provides a fingerprint of the lease, unit, stored monthly rows and payment history. The operation binds a stable client request ID; an ambiguous prior live payment attempt is not converted into a second offline receipt. On sync the server locks the rental request and contract, checks the original fingerprint, cashbox, company, dates and current terms, then calls the existing atomic allocation/posting service on the same transaction as the sync receipt. It verifies that every payment split references the correct company, lease, period and cashbox, the amounts sum exactly to the request, and the linked USD cash debit/rental income credit balance. Changed history is held, with no browser override. Future schedules, guarantees, shared/internal leases, foreign currency and shop-payer accounting remain live-only. No tests, CI, activation or deployment performed.

### Factory production review drafts

Factory Stock Entry now uses the authenticated user's encrypted review-draft store instead of the older company-only cart store. An eligible prepared Admin/Developer can explicitly save or restore the cart, including product identities, quantities, weights, workers, production positions, date, destination and label selections. Restore refuses missing/renamed products rather than silently dropping them. Posting requires a live connection and the existing production route; a draft never reserves bale references, posts stock, starts loading or prints labels. Successful live posting clears only the exact saved draft revision. Full automatic Factory production replay remains open because costed mixes, live attribution, priority allocation and server-assigned bale references need end-to-end handling.
