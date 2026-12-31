# Factory offline operations runbook (Phases 9–11)

**Status: development on `feat/offline-mode-integration`, NOT production-certified.**
All flags stay off, the LAN server stays `read-only`, and nothing here may be
run against production until the release gates at the end are signed off.
Earlier setup steps live in [factory-lan-edge.md](factory-lan-edge.md) (LAN
server install, TLS, Phase 7 fence, Phase 8 voucher replay) and the release
gate in [factory-lan-phase6-certification.md](factory-lan-phase6-certification.md).

## 1. How authority moves

Exactly one database accepts business writes at a time. The Phase 7 PostgreSQL
fence (`phase7_writer.state` + per-table triggers) enforces that at the
database, not only in the application.

| State | Cloud database | Factory LAN server | Laptops use |
|---|---|---|---|
| Normal | `cloud-primary` epoch N | `read-only` (prepared reads only) | cloud |
| Outage | fenced (no writes) | `lan-primary` epoch N+1 | LAN server |
| Handover back | `cloud-primary` epoch N+2, users still fenced at HTTP | frozen `read-only` | nobody writes |
| Normal again | `cloud-primary` epoch N+2, users unfenced | `read-only` | cloud |

During the outage the LAN commits every supported business write together with
immutable evidence in the **same PostgreSQL transaction**. Cloud application is
deliberately a supervised step during the handover window — never a background
loop racing live factory writes — because cloud staging and apply also require
an open cloud epoch.

## 2. What works on the factory server during an outage

| Workflow | LAN-primary | Evidence stream | Cloud apply |
|---|---|---|---|
| Journal voucher (USD, ledger-only, balanced, no attachment) | yes | `vouchers` (Phase 4/8) | `server/edge/stagedVoucherOperatorApply.ts` |
| Factory cash-box Payment / Receipt (USD; one Cash account against expense or income accounts) | yes | `vouchers` (Phase 4/8) | `server/edge/stagedVoucherOperatorApply.ts` — account types re-checked in the cloud; banks, payables, receivables, stock and employees refused |
| Pressing scan confirmation (physical bale press) | yes, existing machine assignments only | `pressing` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply pressing` |
| Stock movement: inventory quick adjust (add / subtract at a location) | yes, existing items and locations | `stock` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply stock` — replayed as a delta; below zero is held for Admin/Developer approve/reject |
| New stock transfer (`POST /api/stock-transfers`, create-from-scratch form; the existing-voucher form is refused) | yes, existing items and locations | `stock` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply stock` — replayed through the same transfer code on the LAN request id, with a cloud voucher number; a source the cloud cannot cover is held for Admin/Developer approve/reject |
| Stock-item master edits: bulk price update, bulk category, bulk rename, bulk unit fix, the update-by-code imports (names, categories, opening balances, barcodes), location prices and single-item edits | yes, existing items only; whitelisted fields (name, unit, selling price, category, group, active, opening balances, location prices, new barcodes) | `stock` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply stock` — each field applied only while the cloud value still equals what the LAN saw; a field the cloud changed meanwhile is held for Admin/Developer approve (LAN value wins) or reject; a re-coded or missing item, a missing category/group/location or a barcode another item holds is reject-only |
| New stock item (`POST /api/stock-items`) and stock item delete (`DELETE /api/stock-items/:id`) | yes; the new item gets an id from the reserved LAN range (1,000,000,000 and up) and keeps the code the user typed; delete only for an item with no stock movements | `stock` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply stock` — the create makes the cloud item and records the LAN-id → cloud-id mapping (`factory_edge_stock_item_map`); every later record naming the LAN id is translated, and waits (no conflict) until the create has applied; a code the cloud already uses is reject-only, an item with the same name is held for Admin/Developer approve/reject; a delete of an item the cloud still holds stock of, or has movements for, is reject-only |
| Changes to an existing stock transfer: edit (`PUT /api/stock-transfers/:id`), finalize/approve (`POST /api/vouchers/:id/finalize` for transfer vouchers, `POST /api/stock-transfers/:id/approve`), revisions (`POST /api/stock-transfers/:id/revisions`) and revision approve/reject | yes; other voucher types cannot be finalized offline (HTTP 423) | `stock` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply stock` — each change carries the transfer as the factory saw it; a transfer created offline is found through its create's receipt; an edit or finalize of a transfer the cloud changed meanwhile is held for Admin/Developer approve (factory change wins) or reject; a stale revision, a revision no longer pending, or a transfer whose offline create was rejected is reject-only |
| Excel stock-transfer import, single and multi-source (`/api/stock-transfer-import/*`: parse and validate only read; import writes) | yes; each import is created through the same code as a hand-typed transfer | `stock` (Phase 9), as an ordinary `stock.transfer.v1` | replayed like any offline transfer, on its LAN request id; a cloud shortfall is held for Admin/Developer approve/reject |
| Excel inventory import for a location (`POST /api/locations/:id/import-inventory`) | yes, existing items only; needs the stock-adjustment permission; a row below zero is refused | `stock` (Phase 9), each row an ordinary `stock.quick-adjust.v1` | each row's quantity change is added to the cloud's own figure (never an overwritten balance); below zero is held for Admin/Developer approve/reject. Offline, an unknown code is reported (not created) and rows are valued at the location's average cost |
| Payment / Receipt edit (`PATCH /api/vouchers/:id/payment-receipt`) and delete (`DELETE /api/vouchers/:id`, Admin) | yes, once batch 4's drill is approved; intercompany transfer legs stay online-only (409) | `payments` (Phase 9), after the payment itself | each record carries a SHA-256 of the voucher (header and every entry) as the factory saw it. A voucher created offline is found through its create's receipt. The change applies through the same code only while the cloud voucher still has that digest. A changed voucher is held for Admin/Developer approve (factory change wins) or reject. A reconciled voucher, an intercompany leg, a closed period or any other posting refusal is reject-only |
| File rename / move (`PATCH /api/files/:id`) | yes, once batch 4's drill is approved; file deletes stay online-only | `attachments` (Phase 9), after the upload | applied only while the cloud file still has the name and folder the factory saw. A file renamed or moved in the cloud meanwhile is held (approve = factory change wins). A missing target folder is reject-only |
| POS sale — cash, bank or credit; USD or another currency at the cashier's entered rate (non-supplier-partner company) | yes, numbered `LAN-<site>-000123` | `pos` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply pos` — replayed through the sale service on its `clientSaleId`; keeps the offline price; below-zero stock or a changed till account is held for Admin/Developer approve/reject |
| Supplier receiving: container offload against its existing purchase orders, and offload edits, with duties, charges, cost corrections and agent lines | yes | `receiving` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply receiving` — same offload lifecycle on the receipt's transaction; cloud prices apply; changed order quantities are held for Admin/Developer approve/reject |
| File upload (Files page), up to 10 MB | yes | `attachments` (Phase 9) + signed file upload | `server/edge/eventStreamOperatorApply.ts apply attachments` — the record syncs first; the relay then uploads the bytes to `/api/edge/sync/files/stage`, accepted only if their SHA-256 matches a staged record; the file is created in the cloud once its bytes arrive; a missing folder is held for approve/reject |
| Supplier, customer, employee and bank Payment / Receipt vouchers (Payments page) | yes, at the rate the user posted | `payments` (Phase 9) | `server/edge/eventStreamOperatorApply.ts apply payments` — same posting code on the receipt's transaction; a posting refusal (closed period, missing party/account) is a reject-only conflict |
| POS return / sale correction (sale edit, `PUT`/`PATCH /api/vouchers/:id/sales`) | yes | `pos` (same stream as the sale) | replayed through the sale-edit core; the sale is found by its client sale id or (pre-outage) voucher id; below-zero stock held for approve/reject |
| POS sale cancellation (`DELETE /api/vouchers/:id`, sales vouchers only, Admin) | yes | `pos` (same stream as the sale) | replayed through the same delete code; the operator tool refreshes the intercompany POS mirror for the date afterwards; a missing or already-cancelled sale is reject-only |
| Login, logout, company switch | yes (session only) | none | n/a |
| All reads covered by prepared offline reads | yes | n/a | n/a |
| Everything else (1,140 write routes) | **refused** with HTTP 423 `EDGE_SYNC_UNSUPPORTED_OPERATION` | none | n/a |

`node scripts/edge/audit-write-coverage.mjs` prints the exact current
inventory and fails if any route becomes writable on the LAN without a reviewed
capture policy.

### Laptops that reach neither the cloud nor the factory server (decision 10)

Such a laptop is a **read-only viewer**. It never takes a write.

- **Ticket.** While the user is signed in online and has unlocked the
  encrypted offline cache (Offline panel, passphrase), the browser seals a
  cold-start ticket with that cache's key. The ticket expires 24 hours after
  that online check.
- **No connection after a restart.** The app shows a passphrase screen
  instead of "Reconnecting". The same passphrase opens the cached data for
  viewing until the ticket expires, under the banner "Not connected to the
  factory server: view only".
- **Writes.** Every write is refused in the browser with HTTP 423
  `OFFLINE_COLD_START_READ_ONLY`, before it can be sent or queued. Buttons stay
  visible; whatever they try to save is refused. Signing in again works as
  soon as a connection returns.
- **Data window.** An encrypted cache now stays readable for 24 hours after it
  was prepared. An unencrypted cache keeps 8 hours and never opens on a cold
  start.
- **Wipes.** Signing out wipes that account's ticket on the laptop. When the
  server reports at the next connection that the account was disabled, all
  its tickets are wiped. When the account was removed from a company, that
  company's ticket and cached data are wiped.
- **Proof.** The expiry is bound into the ticket's encryption, so editing it
  on disk makes the ticket fail to open
  (`tests/ui/offline-cold-start-read-only.test.ts`).

### Standalone laptops: browser offline mode (Phases 13–16)

A laptop's browser can keep working when the internet drops, **without the
factory server**, and send what it saved straight to the cloud when the
connection is back. This reverses decision 10 for the entries listed below:
they are saved; everything else on a disconnected laptop is still refused.

**Switched off.** It needs all three of: the client flag
`OFFLINE_MODE_ENABLED` (still `false`), the cloud setting
`OFFLINE_BROWSER_SYNC_ENABLED=1` (default off; the routes answer 404) and the
offline evidence schema on the cloud database (§3, `offlineSchemaInstall.ts
cloud`). Production has none of them.

**What can be saved offline** (client/src/lib/offline/offlineCoverage.ts and
server/offline/browserSync/browserOperationKinds.ts hold the same list):

| Entry | Live route it replaces | Cloud replay |
| --- | --- | --- |
| Payment / Receipt | `POST /api/vouchers/payment-receipt` | payment posting code, at the entered rate |
| Stock adjustment | `POST /api/inventory/quick-adjust` | quick-adjust code, as a change to the cloud's quantity |
| Stock transfer | `POST /api/stock-transfers` | transfer code, keyed by the operation id |
| New stock item | `POST /api/stock-items` | item create; later entries naming it are translated |
| POS sale | `POST /api/pos/sales` | sale service; must name the account it was paid into |

Journal vouchers keep their existing durable path.

**How a laptop saves.** Only when the app already knows it is offline (browser
offline, failed health checks, or the sealed read-only ticket) is a supported
write saved, never after a request was cut off mid-send. It is stored in
IndexedDB, separate per company and user, sealed with AES-GCM under a
non-extractable key made for that user on that laptop; only a label (type and
amount) is readable. The screen says "Saved offline". A double click within two
minutes is saved once. Records can be edited until they may have reached the
cloud. Every other write is refused with the reason it needs a connection.

**How it syncs** (client/src/lib/offline/browserSync.ts →
`POST /api/offline/browser-sync/operations`): when the connection returns (or
on **Sync now**), the browser re-checks the session and sends the signed-in
user's records for the active company, one at a time, in the order saved per
stream. The cloud takes the actor from the session, builds the Phase 9
evidence envelope from the entered values, runs the same handler as the LAN
replay (authorize → apply → verify) and writes the receipt in the same
transaction, under the laptop's device id. A record counts as synced only when
the receipt names that operation. A lost acknowledgement returns the stored
receipt; a changed record under the same id is refused. Failures retry with
backoff; an expired session pauses; a conflict or refusal stops that stream
until the user decides.

**Conflicts.** The cloud never overwrites: it rolls back and reports the code.
In the offline panel (banner drawer, and Factory settings) the user can try
again, discard (recorded in the cloud as rejected) or, as an Admin or
Developer and only for a code the entry declares overridable, apply it anyway.
The cloud checks the role and the code again.

**Controls.** Connection state, counters (saved, waiting, synced, needing a
decision), Sync now, Pause/Resume delivery, storage used, removing synced
records, and a recovery copy (readable JSON of unsynced entries, for re-entry
by hand if the laptop must be replaced).

**Still needs a connection, and why:**

| Category | Reason |
| --- | --- |
| Editing or deleting existing cloud records | Needs the cloud's current version so nothing is overwritten; the browser has no version token for cloud records yet. |
| Pressing scans | Need the machine's current assignment, the bale and the shift day from the cloud at scan time. |
| Files and attachments | Bytes are not stored on the laptop. |
| Supplier receiving (container offload) | The replay exists, but the browser would need the order lines and prices cached; not wired yet. |
| Payroll, rentals, month-end accounting | Can wait; high conflict risk. |
| Users, permissions, settings | Must change in one place. |
| WhatsApp, chat, other outside services | Unreachable offline. |
| Password or manager-approval actions | Checked by the server at that moment. |
| Everything else | Not reviewed for offline replay. |

**Not verified yet.** The code is covered by automated tests (cloud endpoint on
the full schema; queue, delivery, capture and panel in the browser test
suite). It has not been run on real laptops or in production, and the staging
drills do not cover it yet.

### Full offline mode (Phase A): cloud change feed

Every PC will keep a full local copy of its companies and stay current by
downloading the cloud's change feed. Owner decisions (2026-11-17): stock sold
twice offline goes negative and is flagged (flags may stay open at month end);
the same master edited on two PCs is held for Admin/Developer review; customers
created twice are merged by name; a PC that has not synced for 2 days stops
taking new entries; Windows and Mac; the shared factory server stays paused.
The plan document lists the phases.

**What exists (Phase A1, switched off).**

- `config/pc-sync-table-policy.json` says which rows of every table a PC may
  hold: by `company_id`, through a parent row (a voucher line through its
  voucher), through company columns (inter-company links), membership (users,
  password removed), shared reference data, or excluded with a reason (sync
  bookkeeping, sessions, credentials, mailbox and WhatsApp settings, telemetry).
  `node scripts/pc-sync/audit-table-policy.mjs` checks it against a database
  and fails on an unclassified table, a parent link that does not reach a
  company, a stale rule or a secret-looking column that is not redacted; the
  same check runs in `tests/pc-sync-table-policy.test.ts`.
- A deploy with `OFFLINE_PC_SYNC_ENABLED=1` installs the change feed when it is
  missing, right after its migrations, readable by `erp_app` (the log says
  `Offline PC change feed: installed.`). It gives up after waiting 5 seconds for
  a save, changes nothing, and the next deploy tries again. To install or review
  it by hand, `node scripts/pc-sync/render-change-feed-sql.mjs
  <out.sql> --grant-to=<app role>` writes the install script for that exact
  schema (read-only; it applies nothing). It creates `pc_sync.changes` and one
  trigger per synced table that records each insert, update or delete with its
  transaction id and companies, secret columns removed before storage. The
  application role may only call `pc_sync.watermark()` and
  the other functions listed in `changeFeedMaintenanceSql.mjs`. After that,
  every deploy refreshes the installed feed right after its migrations
  (`refreshChangeFeed.mjs`): new tables get their trigger, existing triggers are
  not touched. If the refresh fails the deploy continues, the log says so, and
  every PC waits (its schema check fails) until a later deploy refreshes it.
- `GET /api/offline/pc-sync/changes?cursor=&limit=` returns pages for every
  company the signed-in user may open (`authorized-companies` in the route
  access manifest). It answers 404 unless `OFFLINE_PC_SYNC_ENABLED=1` and 503
  until the feed is installed.
- A daily job (02:20 UTC, `changeFeedCleanup.ts`) removes changes older than 7
  days. A save writes about 10 to 20 rows (about 20 KB), so the list holds about
  a week of saves. A PC that did not sync for longer gets 410
  `OFFLINE_PC_SYNC_CURSOR_EXPIRED`, sends its waiting entries and copies again.

**Initial full copy (Phase A2, switched off).** A new PC first calls
`GET /api/offline/pc-sync/snapshot/start`, which returns the feed cursor at the
current watermark, the synced tables and the cloud's schema version (a PC on a
different schema must refuse to load). It then reads each table with
`GET /api/offline/pc-sync/snapshot?table=&after=&limit=`, in key order, only the
rows of the companies the user may open, secret columns removed, following
`after` until it is null. Copied rows count as `seq` 0. Finally it replays the
feed from the start cursor; a row that changed while the copy was being read is
repaired by the applying rule below. The installer adds
`pc_sync.snapshot_tables()`, `pc_sync.snapshot_page(...)` and
`pc_sync.schema_version()` for the application role. Covered by
`tests/pc-sync-snapshot.test.ts` (off by default, not installed, company
isolation, child rows through their parent, no password, paging, refusals, and
copy + replay ending equal to the cloud while rows change).

**Automatic app updates.** A merge to main that changes migrations, the desktop
app or the sync code builds a new Windows installer
(`native-builds.yml`, about 30 minutes), updates an installed older version to it
on a Windows runner, and only then publishes it in the `desktop-updates` GitHub
release. The installed app (`desktop/updates.js`) looks there every hour, every 5
minutes while syncing waits for an update, downloads only the changed parts, and
installs when the person agrees or closes the app. A version made for another
database schema than the cloud's waits. `updates.log` in the app's data folder
says what happened. To stop a bad version, delete `latest.yml` from the release;
to replace it, merge the fix or run `desktop-update` from main. The update is
trusted because it comes from this repository over HTTPS with its SHA-512; the
installer is not signed for Windows.

**Row rules.** The recorder and the first copy read rows of every company
through the maintenance scope, because the tables' row security also binds their
owner. Eleven accounting tables have a rule without that scope (listed in
`tests/offsite-backup-hidden-tables.database.test.ts`): their changes reach every
PC, but a first copy leaves out rows they already hold. All eleven were empty on
live on 2026-12-28; give them the maintenance scope before they are used.

**Applying rule for every PC.** Changes arrive in transaction order, which is
not always commit order. The later write to a row always has the higher `seq`
(writes to one row are serialized by its lock), so a PC applies a change only if
its `seq` is higher than the last one it applied to that row, deletes included.

**Guarantees, each covered by `tests/pc-sync-change-feed.test.ts`:** only the
user's companies; a child row's company found through its parent; no password
stored or sent; a row moved to another company reaches the old company as a
removal with its key only; a transaction that commits after a newer one is
never skipped (the cursor stops at the oldest open transaction); paging returns
every change once, in transaction order.

**Known limits.** A user row is not re-sent when the user joins another
company; a child row deleted after its parent is gone, with no foreign key,
reaches no PC; TRUNCATE tells every PC to reload that table (with the full
copy above). A row moved to other companies (for example a voucher moved by the
account migration) also tells every PC to reload each table whose rows find
their company through it (its lines), once per table and transaction; such
moves are rare, and the reload can be large.

**PC side (Phase A3a, switched off).** `scripts/pc-sync/local/` keeps a PC's
own PostgreSQL equal to the cloud. The PC database is built with
`node scripts/db/migrate.mjs apply` (same schema as the cloud);
`prepareLocalDatabase` adds the PC-only `pc_local` schema. `syncOnce` refuses to
load if the cloud's schema version differs, copies each table page by page
(each page commits with its progress, so a PC switched off mid-copy resumes),
then replays the feed with the applying rule; a TRUNCATE empties the table and
copies it again. Foreign keys are switched off only while applying, on the PC
only, because rows of other companies that a row points to are not on the PC.
The cloud never sends passwords: someone can sign in offline only after signing
in on that PC while online (`rememberLocalLogin` keeps a bcrypt hash there);
everyone else gets a password that matches nothing. A password changed in the
cloud keeps working offline on that PC until the next online sign-in there.
The copy belongs to the cloud account that connected the PC: connecting a
different account empties it and copies that account's companies again. Every
sync checks the schema version again, so after a cloud migration the PC stops
syncing (`PC_LOCAL_SCHEMA_MISMATCH`) until the desktop app is updated; it then
sends its waiting entries and copies again only the tables that are new or have
other columns (`schemaUpgrade.mjs`); rows a migration changed are in the feed.
If a migration cannot run on the PC's partial copy, the copy starts again;
entries not sent yet are kept.
`pcSyncFreshness` gives the owner's rule: warning after 24 hours without a
completed sync, new entries stopped after 2 days (reading always works).
`createCloudClient` signs in over HTTPS and keeps only the session cookie.

The ERP server started with `OFFLINE_PC_LOCAL_MODE=read-only` (desktop app
only, never the cloud) refuses every write except sign-in, sign-out and company
switch with `423 OFFLINE_PC_LOCAL_READ_ONLY`, runs no boot data operations or
background jobs (the copy must stay exactly the cloud's), and sends its session
cookie without the Secure flag because it serves plain http on 127.0.0.1 only.
Covered by `tests/pc-sync-local-agent.test.ts` (a second database built from
migrations as the PC).

**Desktop app (Phase A3b, on by itself).** Every build of the desktop app
(`desktop/`, Windows and Mac) that contains the ERP server keeps an offline copy
in the background, with nothing to switch on. `"offlineCopy": false` in
`<userData>/offline-pc.json` sets a PC up without one (the switch older versions
had in the menu, `"enabled": false`, no longer counts), a PC that works in the
office main PC's copy keeps none, and a first copy needs 10 GB free. It starts, all on 127.0.0.1 only: an embedded PostgreSQL in
`<userData>/pc-database`, the sync process (`scripts/pc-sync/local/run-agent.mjs`,
which builds the schema from `migrations/` and syncs every minute), and, once
the first copy is complete, the ERP server in read-only local mode (it binds to
127.0.0.1 in that mode). The window moves between the
cloud and the copy by itself (`desktop/offline/cloudWatch.js`). The app asks the
cloud every 15 seconds, because the website's saved page can hide a lost
connection. After two missed answers it opens the copy; after two answers, once
the entries saved here are sent (at most two minutes), it goes back to the
cloud, each time to the same screen. A page somebody clicked or typed in since it
opened is never taken away: the app asks once per outage, or moves when the next
screen is opened. The window's top bar (`desktop/frame/`) always says where things
stand (*Downloading your data · 14%*, *Synced 2 min ago*, *Working offline · 3
entries to send*, *2 entries need your decision*); clicking it shows the last sync
and any failure code, or the held entries. The sync process's own messages are in
`<userData>/offline-pc.log`. The menu beside it has *Offline copy…*, *Held
entries…* while there are any, and *Office and offline* for the office main PC and
for giving the copy to another account. Nobody connects a PC separately: the ordinary sign-in in the
window (`POST /api/auth/login`, only once the cloud accepted it) also signs the
sync process in, with its own cloud session; the password is kept only as the
local bcrypt hash. The first person's account owns the copy; other people who sign
in are remembered for working offline and never replace it. When the PC has no
sign-in, or the cloud ended it, the next start opens on the sign-in page once.
The database password, session secret and
cloud cookie are kept with the operating system's protected storage.

Building it: `npm run build` in the repository root, then in `desktop/`
`npm run stage:offline` (copies the server, migrations and sync agent into
`build/erp-server` and installs their packages and the embedded PostgreSQL
for the operating system it runs on), then `npm run build:all` on Windows or
`npm run build:mac` on a Mac. Without the staging step the build is the
cloud-only app, exactly as before. The `build-msix` job in `native-builds.yml`
builds the Store package without the local server and an unsigned `.exe`
installer with it. The PC database is always UTF-8 with the built-in `C.UTF-8`
locale, so it does not depend on the PC's language; lists the database sorts can
be ordered differently from the cloud.

**Offline entries on a PC (Phase B1, on with the offline copy).** Unless
`offline-pc.json` says `"entries": false`, the local server runs in
`OFFLINE_PC_LOCAL_MODE=entry`: besides reading, it accepts the entries the cloud
can apply exactly once (payment/receipt, stock adjustment, stock transfer, new
stock item, POS sale). Each runs against the local copy as usual, so the PC sees
it at once, and is recorded in `pc_local.outbox` only if the local route
succeeded. New entries stop with `423 OFFLINE_PC_LOCAL_SYNC_TOO_OLD` once the
copy is 2 days old (or was never completed); reading always works. Rows the PC
creates get ids from 1,000,000,000 up, the offline range the cloud translates,
so they never collide with cloud rows.

The sync process delivers the connected person's entries, oldest first, to
`POST /api/offline/pc-sync/operations`: the cloud's existing offline apply path
(it also needs `OFFLINE_BROWSER_SYNC_ENABLED=1`), applied exactly once as that
person, a changed replay refused, a lost acknowledgement answered with the same
receipt.

**Negative stock (Phase B2, owner decision).** Stock sold twice while PCs were
offline goes negative and is flagged: when the only disagreement is that stock
would go below zero, the cloud applies the entry anyway and writes one row to
`offline_negative_stock_flags` (migration 0010) in the same transaction. An Admin
or Developer of the company lists them with
`GET /api/offline/pc-sync/negative-stock-flags` (`?status=all` includes closed
ones) and closes one with a note through
`POST /api/offline/pc-sync/negative-stock-flags/:id/resolve`. Flags may stay open
at month end. Any other conflict writes nothing and is held; **Held
entries…** (top bar or menu) lets an Admin or Developer approve it (the cloud re-checks the
role) or anyone discard it. Entries made by other people on the PC wait until they connect it; switching
the connected account is refused while the current one still has entries to
send, held or unconfirmed, and the refused account's new session is signed out
at once (the PC keeps delivering as the person already connected). Each person
and company on a PC is a separate device to the cloud (an id derived from the
PC's), because the cloud binds a device to one user and company. An entry is
recorded under a database lock that the sync process takes alone while it
checks, undoes local writes and pulls, so no entry starts in between (a save
that waits more than 5 seconds answers `503 OFFLINE_PC_LOCAL_SYNC_BUSY`; try
again). A save interrupted mid-request (the PC or server stopped) is marked
unconfirmed after 10 minutes and appears in **Held entries…** to send or
discard. Once nothing is outstanding, the PC undoes its own local writes
(recorded by a trigger that the sync process's own writes skip) and pulls the
feed, which brings back the cloud's version of every delivered entry. While
entries are outstanding the pull waits, so cloud rows never mix with undelivered
local ones. Covered by `tests/pc-sync-offline-entries.test.ts`.

Admins and Developers see these flags in the **Conflict Center**
(`/conflicts`, `/factory/conflicts`), under "Negative stock from offline PCs":
open flags first, each closed with a note (a note is required); closed ones on
request. The card is not shown when PC sync is off or to anyone else.

**Payment / Receipt edits and deletes on a PC.** In entry mode the PC also
accepts editing and deleting a Payment or Receipt it holds (synced from the
cloud or made on the PC). The live route computes the same evidence the
factory LAN server records, including the voucher as it stood, and writes it to
`pc_local.outbox` as a finished envelope in the change's own transaction (so
the change and its record commit together). The cloud accepts an envelope only
on `POST /api/offline/pc-sync/operations`, only for these two kinds, and only
when it names the signed-in person, username and company; the same exactly-once
handlers apply it. If the voucher changed in the cloud since the PC copied it,
the change is held (`PHASE9_PAYMENT_CHANGED`) for an Admin or Developer to
approve, or for anyone to discard on the PC. A voucher made on the PC is named
by its local id, which the cloud resolves through that PC's receipt for the
create. Every other delete on a PC is refused before any handler runs
(`423 OFFLINE_PC_LOCAL_DELETE_NOT_SUPPORTED`): it could not be replayed. An edit
by a different person than the one who made the payment on the same PC waits,
because each person is a separate device to the cloud. Covered by
`tests/pc-sync-offline-edits.test.ts`.

**Stock item edits and deletes on a PC.** In entry mode the PC also accepts the
stock item master changes the factory LAN server records: a single item's edit,
bulk prices, categories, renames and units, the barcode, category and name
imports, opening balances, and location selling prices. Only the fields the
cloud can replay change (name, unit, selling price, category, stock group,
active, opening quantity, rate and value, location prices, aliases); changing
any other field, such as the code, is refused
(`EDGE_PHASE9_STOCK_ITEM_FIELD_CLOUD_ONLY`). An item can be deleted on a PC only
while it has no inventory and no stock movements. Each change is recorded as
"field: before -> after" in the change's own transaction; if the cloud changed
the same field since the PC copied it, the change is held
(`PHASE9_STOCK_ITEM_CHANGED`) instead of overwriting. Items made on the PC are
translated to their cloud items, so they can be edited before the next sync.
Covered by `tests/pc-sync-offline-stock-item-edits.test.ts`.

**Stock transfer changes on a PC.** In entry mode the PC also accepts the
transfer changes the factory LAN server records: editing a transfer, finalizing
or approving it (finalizing any other voucher is refused with
`423 OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED`), and creating, approving or
rejecting a revision. Each is recorded with the transfer as it stood, in the
change's own transaction. A transfer made on the PC keeps its local id as its
reference, so it can be changed before the next sync; if the cloud's transfer
changed since the PC copied it, the change is held instead of overwriting.
Covered by `tests/pc-sync-offline-transfer-edits.test.ts`.

**Receiving and file changes on a PC.** In entry mode the PC also accepts
container offloads against existing purchase orders (a first offload or an
edit, with duties and charges, exactly as entered) and renaming or moving a
stored file. Each is recorded in the change's own transaction, as the factory
LAN server records it. A container the cloud does not have, or whose purchase
order quantities changed since the PC copied them, is held instead of being
applied. Deleting files on a PC is refused (`OFFLINE_PC_LOCAL_READ_ONLY`).
Covered by `tests/pc-sync-offline-receiving-files.test.ts`.

**File uploads on a PC.** In entry mode the PC also accepts file uploads of at
most 10 MB, recorded as the factory LAN server records them (name, type, size
and SHA-256) in the upload's own transaction. When it syncs, the PC first sends
the file's bytes, read from its own stored copy, to
`POST /api/offline/pc-sync/files`, which keeps them only when they hash to the
declared SHA-256; then it sends the record, whose apply stores the file once. A
record whose bytes never arrived creates nothing. If the PC's copy no longer
matches its record, the entry is refused on the PC (`PC_SYNC_FILE_CHANGED`, or
`PC_SYNC_FILE_MISSING` when the copy is gone) instead of sending other bytes.
Covered by `tests/pc-sync-offline-file-uploads.test.ts`.

**POS sale edits and cancellations on a PC.** In entry mode the PC also
accepts editing a POS sale (a return or correction) and cancelling one, both
recorded as the factory LAN server records them, in the change's own
transaction. The sale is named by its till sale id, so sales made on the PC can
be edited or cancelled before the next sync. Because a PC builds its record
itself, the cloud re-checks the live sale-edit rules against the person's
current access before applying an edit: a cashier only at their own location,
inside the daybook edit window, without changing the date, payment or
location; a Manager or Owner within their daybook edit days; Admin and
Developer without a date limit. The window is measured when the edit reaches
the cloud, so an edit made offline near the end of the window may be held. An
edit outside these rules is held as `PHASE9_POS_EDIT_NOT_ALLOWED` and cannot be
force-applied: it is re-entered online. A cancellation still needs Admin or
Developer (`PHASE9_ACTOR_ROLE_NOT_PERMITTED`). Supplier-partner sales stay
online-only. Covered by `tests/pc-sync-offline-pos-edits.test.ts`.

**Journal vouchers on a PC.** In entry mode the PC also accepts Journal
vouchers (`POST /api/vouchers/journal`), recorded as entered. The cloud posts
each one once through the same service as the live route
(`server/services/accounting/journalVoucherPosting.ts`): the same balance
check, the rate the cloud approves for that date, the central posting engine,
order-charge sync, employee balances, audit and factory daybook row. A journal
that is unbalanced, falls in a closed period, names an account the cloud does
not have or has no approved rate is held as `PHASE9_JOURNAL_REFUSED` (it cannot
be force-applied); one by a cashier is held as `PHASE9_ACTOR_ROLE_NOT_PERMITTED`
(the live route is not open to POS). Journals are PC-only: the browser offline
route refuses them (`OFFLINE_BROWSER_KIND_NOT_SUPPORTED`). Editing or deleting a
journal on a PC is still refused. Covered by
`tests/pc-sync-offline-journals.test.ts`.

**Accounting Sales and Purchase vouchers on a PC.** In entry mode the PC also
accepts accounting Sales and Purchase vouchers entered through the voucher screen
(`POST /api/vouchers/with-entries`), but only those the protected central path
takes and the factory LAN server records: an active (not optional) USD voucher
with a client request id, at least two lines, each a debit or a credit with at
most two decimals. Any other voucher type, and an optional or non-USD voucher,
is refused on the PC before it is saved (`423 OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED`).
The cloud posts each one once through the same service as the live route
(`server/services/accounting/centralGenericVoucherCreate.ts`): customer lines
take the customer's linked ledger, then the central posting engine, employee
balances and audit. A voucher that is unbalanced, falls in a closed period,
names an account or customer the cloud does not have, or a ledger that does not
match the customer's linked ledger is held as `PHASE9_SALES_VOUCHER_REFUSED`
or `PHASE9_PURCHASE_VOUCHER_REFUSED` (reject-only); one by a cashier is held as
`PHASE9_ACTOR_ROLE_NOT_PERMITTED`. Each type is its own kind
(`voucher.sales.v1`, `voucher.purchase.v1`), so a voucher is posted only as the
type it was saved as. A save the PC answers as a replay of one it already made
(same client request id) is not queued again. Both are PC-only, and container
purchase orders stay online-only. Covered by
`tests/pc-sync-offline-accounting-vouchers.test.ts`.

**Phase C owner decisions (2026-11-20).** A customer created on a PC that looks
like one the cloud already has is held for review, never created silently. An
edit made on a PC to a customer, supplier or account that was also changed in
the cloud is held: the cloud version stays until the edit is approved
(overwriting) or rejected. Only an Admin or Developer decides held master
records, as for every other held offline item.

**New customers on a PC (Phase C1).** In entry mode the PC accepts
`POST /api/customers`. The customer service records the new customer as
`customer.create.v1` in the customer's own transaction, with the PC's ids for
the customer and for the receivable ledger account it opens. A customer the
cloud could not replay (for example a negative opening) is refused on the PC
(`423 OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED`). The cloud creates its own
customer and ledger through the same service as the live route, with its own
customer code, and records which cloud row each PC id became
(`factory_edge_pc_record_map`, migration 0013). Later entries from that PC that
name its customer or ledger (`customerId`, `ledgerAccountId`, or a `customer` /
`ledger` account) are translated to the cloud's ids before they are applied; one
naming a customer the cloud has not created yet waits
(`202 PHASE9_PC_RECORD_NOT_YET_SYNCED`). A customer with the same name
(ignoring case and spaces) or the same phone (last 9 digits) as an existing one
is held as `PHASE9_CUSTOMER_POSSIBLE_DUPLICATE`. In the PC app's held-entries
dialog an Admin or Developer either creates it as a new customer, or picks one
of the existing customers it looks like ("Same as …"): nothing is created, and
the PC's customer and ledger are filed as that customer's, so its sales and
payments from the PC post to it. A merge is refused while the PC's customer
carries an opening balance (`PHASE9_CUSTOMER_MERGE_OPENING_BALANCE`, it would be
lost), names a customer the company does not have
(`PHASE9_CUSTOMER_MERGE_TARGET_MISSING`), or opened a ledger the existing
customer does not have (`PHASE9_CUSTOMER_LEDGER_NOT_OPENED`); the entry stays
held for another decision. Discarding it on the PC also refuses the outstanding entries that
name it or its ledger (`PC_SYNC_NAMES_DISCARDED_CUSTOMER`), so they don't hold up
later entries; they must be entered again against an existing customer.
The cloud files a PC's customers under the PC's record key (one per PC and
company, the same for everyone using the PC), so an entry one person makes can
name a customer another person created on that PC. A POS credit
or cash sale paying into the PC's ledger is translated the same way. Customers created by Create Only users are held as
`PHASE9_ACTOR_ROLE_NOT_PERMITTED`, because the replay cannot repeat that
role's verified-create check. Covered by `tests/pc-sync-offline-customers.test.ts`.

Customer edits on a PC (Phase C2, `customer.update.v1`). Editing a customer's
name, phone, active flag, statement note or payment terms on a PC records only
the changed fields, each with the value the PC had before the edit. The cloud
applies them through the live update service (history rules and audit row
included). If the cloud changed one of those fields meanwhile, the edit is held
as `PHASE9_CUSTOMER_EDIT_CLASH`, listing each field with the PC's before value,
the PC's new value and the cloud's value; the cloud's version stays until an
Admin or Developer approves (the PC's values win) or discards it. A cloud change
to a field the PC did not touch is kept. An edit of a customer removed in the
cloud is held as `PHASE9_CUSTOMER_EDIT_TARGET_GONE`. Openings, the linked
ledger and the code cannot be edited offline (`OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED`).
Covered by `tests/pc-sync-offline-customer-edits.test.ts`.

Suppliers on a PC (Phase C3). A supplier created on a PC (`supplier.create.v1`)
is created once in the cloud through the live service; the PC's code is kept
when the cloud does not use it yet, otherwise one is derived from the name. Its
local id is mapped (`factory_edge_pc_record_map`, widened to suppliers by
migration 0014) and translated in later entries that name it (`supplierId` on a
voucher line, `accountType: "supplier"` on a journal or payment line). One with
the same name or phone as an existing supplier is held as
`PHASE9_SUPPLIER_POSSIBLE_DUPLICATE`; in the PC app an Admin or Developer creates
it as new or picks the existing supplier it is (refused while it carries an
opening balance, `PHASE9_SUPPLIER_MERGE_OPENING_BALANCE`). Discarding it also
refuses the outstanding entries naming it (`PC_SYNC_NAMES_DISCARDED_SUPPLIER`).
An edit (`supplier.update.v1`: name, email, phone, address, tax id, payment
terms, active) applies like a customer edit; a field the cloud changed meanwhile
is held as `PHASE9_SUPPLIER_EDIT_CLASH`, and an edit of a removed supplier as
`PHASE9_SUPPLIER_EDIT_TARGET_GONE`. The opening, the code and the stock group
cannot be changed offline. Covered by `tests/pc-sync-offline-suppliers.test.ts`.

Ledger accounts on a PC (Phase C4, owner decision 2026-11-21). Every ledger
account created on a PC (`ledger_account.create.v1`) is held for review as
`PHASE9_LEDGER_ACCOUNT_REVIEW`, listing the existing accounts with the same name
or code, so the chart of accounts never changes without an Admin or Developer.
Entries from the PC naming it wait meanwhile. In the PC app's held-entries
dialog they approve it (created through the live service, with the same name,
reserved-code, opening and sub-type rules; the PC's code is kept when free) or
pick the existing account it is: the same account type only
(`PHASE9_LEDGER_ACCOUNT_MERGE_TYPE_MISMATCH`), and never one carrying an
opening balance (`PHASE9_LEDGER_ACCOUNT_MERGE_OPENING_BALANCE`). An approval the
account rules refuse (e.g. the name is already used) stays held as
`PHASE9_LEDGER_ACCOUNT_CREATE_REFUSED`. Discarding it refuses the entries
naming it (`PC_SYNC_NAMES_DISCARDED_ACCOUNT`). A parent created on the PC and
foreign-currency openings are not taken offline. Covered by
`tests/pc-sync-offline-ledger-accounts.test.ts`. This completes Phase C.

Journal edits on a PC (Phase D1a, `voucher.journal-edit.v1`). Editing a posted,
non-optional Journal on a PC records its new inputs and the SHA-256 of the
voucher as the PC saw it (the same digest as Payment edits). The cloud finds the
journal by its id, or (made on the same PC) through that PC's receipt for its
create, and applies the edit through the live journal code only while its
voucher is unchanged; otherwise it is held as `PHASE9_JOURNAL_CHANGED` until an
Admin or Developer approves (the PC's edit wins) or rejects it. A journal with
an intercompany counterpart (`PHASE9_JOURNAL_INTERCOMPANY`), a removed or
optional journal (`PHASE9_JOURNAL_MISSING`), a closed period or any other
refusal of the posting code can only be rejected. On the PC, an edit of an
optional journal or of one with an intercompany counterpart is refused
(`OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED`). Covered by
`tests/pc-sync-offline-journal-edits.test.ts`.

Container Purchase voucher edits on a PC (Phase D1b, owner decision
2026-11-21, `voucher.purchase-edit.v1`). Editing a container purchase voucher's
lines on a PC records the new lines, the day of the edit and the SHA-256 of the
voucher and its purchase order (lines and total) as the PC saw them. The cloud
applies it through the live purchase-edit code (order lines and total,
container totals, goods lines, goods in transit, audit) only while both are
unchanged; otherwise it is held as `PHASE9_PURCHASE_CHANGED` until an Admin or
Developer approves (the PC's edit wins) or rejects it. Admin, Owner and
Developer may edit any such voucher; a Manager only one dated the day the edit
was made (`PHASE9_ACTOR_ROLE_NOT_PERMITTED` otherwise). A removed voucher
(`PHASE9_PURCHASE_MISSING`), a closed period or any other refusal can only be
rejected. Only purchase vouchers the cloud already has can be edited offline.
Covered by `tests/pc-sync-offline-purchase-edits.test.ts`.

Reversals on a PC (Phase D2, `voucher.reversal.v1`). Reversing a posted voucher
on a PC ("reverse" with a reason, or "exact") records the original (its cloud
id, or the local id of its create on this PC), the SHA-256 of the original as
the PC saw it, and the reversal date (the day it was made when none was given).
The cloud posts the mirror voucher through the live reversal code (Admin, Owner
or Developer, as live) only while the original is unchanged; otherwise it is
held as `PHASE9_REVERSAL_CHANGED`, and approving posts the reversal against the
current version. An original already reversed, an intercompany or trip-owned
voucher, a closed period or any other refusal of the correction policy is held
as `PHASE9_REVERSAL_REFUSED` and can only be rejected; an original the cloud
does not have as `PHASE9_REVERSAL_ORIGINAL_MISSING`. Covered by
`tests/pc-sync-offline-reversals.test.ts`.

Customer and supplier deletes on a PC (Phase D3, `customer.delete.v1`,
`supplier.delete.v1`). Removing a customer or supplier on a PC records the
record (its cloud id, or the local id of one created on this PC) and the
SHA-256 of the record and its posted voucher lines as the PC saw them. The cloud
removes it (soft delete with its audit row, through the live service) only
while both are unchanged; a record edited or posted to in the cloud meanwhile is
held as `PHASE9_CUSTOMER_DELETE_CHANGED` / `PHASE9_SUPPLIER_DELETE_CHANGED`
until an Admin or Developer approves or rejects it. A record already removed in
the cloud is left as it is. Covered by `tests/pc-sync-offline-party-deletes.test.ts`.

Credit and Debit Notes on a PC (Phase D4a, `credit-note.create.v1`). A note
created on a PC records its inputs; the cloud creates it once through the live
service (gapless number, cash and inventory lines, stock movements,
revaluation, variance, audit). A stock item or cash ledger the PC created is
translated first, and the note waits until it exists. A refusal by the service
(e.g. a location of another company) is held as `PHASE9_CREDIT_NOTE_REFUSED` and
can only be rejected. Covered by `tests/pc-sync-offline-credit-notes.test.ts`.

Credit and Debit Note edits on a PC (Phase D4b, `credit-note.edit.v1`). The edit
records the note's new inputs, the note (its cloud id, or the PC's own create)
and the SHA-256 of the note as the PC saw it. The cloud applies it through the
live service (`updateCreditNoteTx`: old lines moved back, new ones posted, audit)
only while the note is unchanged; otherwise it is held as
`PHASE9_CREDIT_NOTE_CHANGED` for an Admin or Developer to approve (the PC's edit
wins) or reject. A note it cannot find (`PHASE9_CREDIT_NOTE_MISSING`), a closed
period or a refusal by the service (`PHASE9_CREDIT_NOTE_EDIT_REFUSED`) can only
be rejected. Covered by `tests/pc-sync-offline-credit-note-edits.test.ts`.

Ledger account edits on a PC (Phase D5a, `ledger_account.update.v1`). Only the
fields that changed travel, each with its value before and after. Like an
account a PC creates, every edit is held (`PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW`,
showing the PC's values and the cloud's current ones) until an Admin or
Developer approves it; approving applies it through the live service
(`updateLedgerAccountTx`), judging the code/active and system-account rules
against the editor's current role. An edit of an account the PC created waits
until that account exists. An approved edit the live rules refuse is held as
`PHASE9_LEDGER_ACCOUNT_EDIT_REFUSED` and can only be rejected. A change of a
foreign-currency opening is not taken offline. Covered by
`tests/pc-sync-offline-ledger-account-edits.test.ts`.

Changes none of these entries can carry (a Journal with a location, another
voucher type, an edit with unusual fields) are recorded as whole requests; see
"Everything else on a PC" below. What stays online-only, each with its reason, is
in the `*OnlineOnlyRoutes.ts` files of `server/offline/factoryReplay/`.

Phase D is complete.

### Factory screens on a PC (Phase E)

Owner decision 2026-11-23: the production floor, factory POS and daybook, sales
orders and dispatch, and workers, payroll and factory purchasing work offline on
a PC. Owner decision 2026-12-29: so does everything else that can; see
"Everything else on a PC" below.

A factory screen is not rebuilt as a separate offline entry. The request the
person made is recorded and replayed in the cloud through the same route
(`factory.request.v1`):

- On the PC, the request runs on one local transaction that every database
  call of the route goes through (`server/lib/pinnedDbClient.ts`). The PC's
  write capture logs each row the route inserts, updates or deletes; on a 2xx
  answer those rows, with the request as made (method, path, query, body and
  the few headers routes read), become the entry, and the route's writes and the
  entry commit together. Any other answer rolls everything back, and the screen
  sees the answer only after that (`server/offline/pcLocal/factoryRequestCapture.ts`).
- In the cloud (`server/edge/factoryRequestApply.ts`) the PC's own ids the
  request names become the cloud ids they were filed as (a request naming one
  not filed yet waits). A row the PC updated or deleted must still be what the
  PC saw, or, for a row an earlier replay wrote for that PC, what that replay
  left (`factory_edge_pc_row_digests`); otherwise the request is held as
  `PHASE9_FACTORY_ROW_CHANGED` for an Admin or Developer to approve (the request
  is replayed) or reject. The request is then replayed in-process through the
  live route on the sync receipt's own transaction, as the person with their
  current role, so the route's own checks, numbering, postings and audit run as
  for any request, exactly once. A refusal (4xx) is held as
  `PHASE9_FACTORY_REQUEST_REFUSED` and can only be rejected; a server failure is
  retried. The rows the replay created are paired with the PC's (same table, same
  order) and filed (`row:<table>` in `factory_edge_pc_record_map`, migration
  0015); a replay that created a different number of rows can only be rejected
  (`PHASE9_FACTORY_REPLAY_DIVERGED`).
- A PC gives each table's new rows ids from its own block of a million
  (`pc_local.id_slots`), so a local id alone names one table's row.
- The routes taken offline are listed in
  `server/offline/factoryReplay/factoryOfflineRoutes.ts`; every other factory
  write stays refused on a PC (423).

Phase E1: factory POS sales (create, edit, cancel) and the daybook (edit, cost
edit, delete, void). `tests/pc-sync-offline-factory-requests.test.ts` exercises a
sale's create, edit, clash and cancel and a daybook entry's edit and delete.

Phase E2 to E8: the production floor (raw stock, stock entry, mix batches,
pressing and finalizing, bales, sheets and sacks, ground scans, positions, the
planner, the product list, and the Consumption / Production / Mixed vouchers
through `/api/stock-adjustments` and `PATCH /api/vouchers/:id/adjustment`),
customer orders and proformas, dispatch, loads and container plans, workers,
advances, attendance and bonuses, payroll, and factory purchasing (containers,
shipping rows, suppliers and their payments, FX transfers, transporters,
agents). Tested end to end: `tests/pc-sync-offline-factory-floor.test.ts`
(stock entry, raw stock adjustment and its removal, pressing and finalizing, a
Production voucher and its edit) and `tests/pc-sync-offline-factory-business.test.ts`
(a customer and its order, a dispatch batch, an advance and the payroll that
deducts it, a supplier and a transporter).

Review fixes: a replay answered 408, 425 or 429 (for example the person's
request rate being spent while a backlog drains) is retried by the next sync run
instead of being recorded as a refusal; and the changed-row check reads each row
with a row lock held by the replay's transaction (migration 0024), so no online
change lands between the check and the replay's write.

Phase E is complete.

### Everything else on a PC (owner decision 2026-12-29)

Every write the server declares is on exactly one list, proved by
`tests/pc-sync-offline-factory-coverage.test.ts`: an entry kind of its own, a
recorded request (`FACTORY_OFFLINE_ROUTES`), or online-only with a reason
(`ONLINE_ONLY_ROUTES`). A new route fails that test until it is on one. A
recorded request works in one of four ways:

| `handling` | On the PC | In the cloud |
|---|---|---|
| none | Saved at once. | Replayed; held when a row it changed was changed online since. |
| `review` (merges, bulk deletes, year end) | Saved at once. | Always held (`PHASE9_FACTORY_REVIEW_REQUIRED`) for an Admin or Developer; approving runs it on the cloud's current records. |
| `queued` (WhatsApp) | Not run; answered 202 with `X-Offline-Queued`, and the screen says it goes out later. | Sent on the next sync. |
| `local` (previews, exports, PDFs, barcodes) | Runs, keeps nothing. | Nothing is sent. |

- **An entry kind that cannot carry a change** refuses it inside its
  transaction; the same request is then recorded whole
  (`server/offline/pcLocal/recordAsRequest.ts`).
- **Files.** An upload's bytes (at most 10 MB) are kept on the PC with the entry
  and delivered before it, checked by SHA-256.
- **Bale labels.** A PC gives labels numbers from ranges of its own: `REF` and
  nine digits (`scripts/pc-sync/local/baleNumbers.mjs`). The entry carries the
  numbers and the cloud keeps exactly those
  (`server/services/factory/baleNumbers.ts`); the company's own six-digit
  numbering never follows them.
- **Statements that fail harmlessly.** A route that ignores a failed query keeps
  working on the recorded transaction: each statement has its own savepoint
  (`isolateFailures` in `server/lib/pinnedDbClient.ts`).
- **Online-only:** accounts, passwords and permissions; whole-company resets and
  repair tools; two companies' books together; live approvals; chat,
  notifications and tickets; AI; container tracking services; the report
  builder; REF SAC stock; the FX agent wallet funding.

Tests: `tests/pc-sync-offline-everything.test.ts`.

### The office main PC

One PC of an office can hold the copy for all of them. On it: menu →
**Office and offline → This is the office main PC**. The app then answers the office network on HTTPS port
5180 and passes requests to the PC's own ERP server, which itself stays on
127.0.0.1 (`desktop/offline/officeShare.js`). Only private network addresses are
answered. On each other PC: **Office and offline → Use the office main PC…**, with the
address and the 16-character code the main PC shows. The code names the main PC's
own certificate, so no other machine can take its place. When the cloud cannot
be reached those PCs open the main PC's copy, and everyone sees each other's work at once.

- **Signing in.** With internet, the cloud checks the password and the main PC
  remembers a bcrypt hash of it and the person's cloud session (sealed with a key
  Windows protects). Without internet only people who signed in on the main PC
  before can sign in. A password the cloud refuses also stops working there.
- **Delivery.** Each entry is sent under the account of the person who made it. A
  person whose cloud session ran out (24 hours without use) signs in on the main
  PC again; until then their entries wait, and the top bar says so.
- **Records made by one person and used by another** are found through the PC's
  shared record map (`server/offline/pcSync/pcSharedRecords.ts`).
- **Windows** asks once whether the app may use the network: allow *Private
  networks*. The main PC must stay on, with the app open.
- **Settings:** `PC_SYNC_CLOUD_URL` and `PC_LOCAL_PEOPLE_KEY`, set by the desktop
  app only.

Tests: `tests/pc-sync-office-main-pc.test.ts`, `tests/desktop-office-main-pc.test.ts`.

**Not installed anywhere and not verified on real Windows or Mac PCs.** The
packaged app was started, closed and restarted with its database, sync process
and read-only server on Linux only, without a cloud to sync with; the embedded
PostgreSQL on Windows/Mac and the packaged installers need a test on one PC of
each kind before any rollout.

### Entries left in the old browser queues

Some browsers still hold entries saved offline before the current design
(localStorage `erp_offline_queue`, IndexedDB `syncQueue`). They were never
sent, and they never will be automatically.

- **Move.** At the next sign-in on that browser they move into an encrypted
  store, under a non-extractable key held by that browser. The originals are
  removed only after the encrypted copies are stored.
- **Who sees them.** Admin, Owner and Developer users of the company get a
  list showing date, type and amount. The old entries recorded no user, so
  they are not shown to other roles. Entries with no known company appear for
  every company.
- **Choices.** **Re-enter** shows the entry's full details; the user types it
  again through the normal form, which goes through the server's checks, then
  marks it re-entered. **Discard** drops it. The form is not pre-filled.
- **Log.** Each choice is recorded in the audit log with the user's name
  (`POST /api/offline/legacy-queue/decisions`, table
  `offline_legacy_queue_entries`) before it takes effect. If it cannot be
  recorded, nothing changes.
- **Retention.** Entries nobody handles are deleted after 30 days.

### Plan batches stay off until their staging drill is approved

The rows added by the owner-approved plan of 2026-11-05 are:
- batch 2: new stock items and item deletes;
- batch 3: transfer edits, finalizes and revisions, and the Excel transfer
  and inventory imports;
- batch 4: Payment / Receipt edits and deletes, and file renames and moves.

They are refused on the factory server (HTTP 423) until the owner has run
that batch's staging drill and approved it. The drill scripts, the drill
record and the reconciliation command are in
[offline-drills/](offline-drills/README.md). Record the approval in
`deploy/lan/.env` and restart the server:

```
EDGE_APPROVED_PLAN_BATCHES=2,3
```

On the factory server, Payment / Receipt creates, edits and deletes are served
by the payment routes that record them for the cloud, not by the central
posting routes. They use the same posting code the cloud replays, and the
same `clientRequestId` keeps a retried create from posting twice.

Leave it empty to keep every plan batch off. An unknown value stops the
server at startup (`EDGE_PLAN_BATCHES_INVALID`). The coverage audit lists
each gated route with its `planBatch`. Workflows approved before the plan are
not gated, and neither is the operator Pause/Resume button, which writes no
business data.

### Why the remaining workflows are online-only on the factory server

This is about the factory LAN server. A PC's own copy does more: see
"Everything else on a PC" above.

A workflow is approved only when it has: an atomic LAN capture in its own
transaction, a typed and hashed event contract, a cloud apply handler that
reproduces the effect exactly once under the writer fence, deterministic
conflict detection, and a PostgreSQL reconciliation test. Enabling a route
without all of that would let the factory record transactions that cannot be
reconciled safely, which is worse than refusing them.

- **Merging or re-coding stock items (owner decision 2026-11-05: stays
  online-only); inventory cost-price imports; legacy
  transfer line edits (`PATCH /api/stock-transfer-items/:id`), the voucher
  editor's transfer save (`PATCH /api/vouchers/:id/transfer`) and reopen;
  bale lifecycle, production finalisation:** a merge or re-code rewrites the
  identity every other offline record uses to find its item; the cost-price
  import and the remaining transfer paths go through separate code that has
  no replay handler yet. Quick adjustments, inventory imports, new and imported transfers,
  transfer edits, finalizes and revisions, new items, item deletes and master
  edits of existing items are offline (above).
- **Deletes and edits of other voucher types:** each posts money and stock
  together through the central posting engine with multi-currency, tax and
  numbering rules. Only POS sales and Payment / Receipt vouchers are edited
  or deleted offline (above). Intercompany transfer legs stay online-only.
- **Other documents and imports:** offline file upload, rename and move cover
  the Files page; file deletes, imports and document exports stay
  online-only.
- **Pressing voids/corrections and machine assignment changes:** supervisor
  actions on the cloud's view of the same records; they stay cloud-only so a
  void can never race a LAN scan of the same bale.

Adding a workflow means registering a new event kind in
`server/edge/eventProtocol.mjs`, a capture call inside the route's
transaction, an apply handler, and drill coverage — the framework is shared.

### Owner-approved offline policies (2026-11-01)

The owner approved these rules for the remaining workflows. Each workflow is
switched on only after it is implemented, passes its outage drill on the
owner's staging cloud and spare factory server, and gets owner sign-off.

| Workflow | Offline rule | When the cloud disagrees after the outage |
|---|---|---|
| Stock movements | Recorded as quantity changes (deltas), never overwrites. | A movement that would take cloud stock below zero is **held** for an Admin/Developer to approve or reject. Nothing is dropped silently. |
| POS sales | Separate invoice series per factory server (for example `LAN1-000123`). Prices, tax and exchange rates are the last values synced before the outage; the receipt says "offline price". Cash sales only; no credit sales above the owner's limit. | Price or rate drift is recorded, not re-priced; the sale keeps its offline price. |
| Payments | Factory cash box only, USD or the last synced rate. No bank transfers and no supplier payments offline. | Held for review if the cash account changed or was closed in the cloud. |
| Supplier receiving | Only against purchase orders that already exist; quantities only, no price changes. | The price is applied by the cloud when the receipt syncs; a receipt against a changed or closed order is held. |
| Attachments | Up to 10 MB per file, kept on the factory server; the record syncs first, then the file, and each upload is checked for completeness (hash). | A file whose hash does not match is rejected and re-sent. |

Owner decision 2026-11-02 extended these: offline POS takes credit, bank and
non-USD sales at the rate the cashier enters, plus returns and cancellations;
supplier, customer and bank payments; receiving edits with duties and charges;
and stock transfers and stock-item bulk edits/imports (the rules in section 2).

Conflict reviewers: users with the **Admin** or **Developer** role. Held
items are listed in the operator status panel and decided with the audited
operator tools.

## 3. One-time installation (DBA, maintenance window)

1. Follow [factory-lan-edge.md](factory-lan-edge.md) §1–4 for the LAN server.
2. Install the evidence schema with a privileged migration login (never the
   runtime role), once per database, in a reviewed maintenance window:

   ```bash
   FACTORY_OFFLINE_SCHEMA_INSTALL_ACK=DBA_REVIEWED_MAINTENANCE_WINDOW \
     node --import tsx server/edge/offlineSchemaInstall.ts cloud   # on the cloud DB
   FACTORY_OFFLINE_SCHEMA_INSTALL_ACK=DBA_REVIEWED_MAINTENANCE_WINDOW \
     node --import tsx server/edge/offlineSchemaInstall.ts lan     # on the LAN DB
   ```

   Each target installs in one transaction. Then (re)install the Phase 7 fence
   (`deploy/lan/install-writer-fence.sql`) so the new tables are fenced.
3. Grant the restricted runtime role only what it needs. In addition to the
   business DML the application already uses, the event apply needs:
   - `INSERT` on `factory_edge_staged_events`, `factory_edge_applied_events`,
     `factory_edge_event_conflicts`; `INSERT, UPDATE` on
     `factory_edge_event_stage_cursor` and `factory_edge_event_apply_cursor`;
   - `UPDATE` on `factory_pressing_machines`, `factory_pressing_assignments`,
     `factory_bales` (PostgreSQL requires it for the `SELECT … FOR UPDATE` row
     locks the live route also takes);
   - **no** privilege on `factory_edge_event_conflict_decisions` beyond
     `SELECT` — conflict decisions are a DBA action.
   - Re-running `deploy/lan/prepare-restricted-role.sql` after the
     evidence schema is installed keeps this boundary: its broad business-table
     grant is followed by read-only access to `factory_edge_apply_approvals`,
     `factory_edge_event_conflict_decisions` and
     `factory_edge_sync_control_log` (approvals, conflict decisions and relay
     pause/resume are DBA operator actions).
4. The LAN write guard admits pressing scans only when the capture tables and
   their immutability triggers exist; otherwise scans get HTTP 503
   `EDGE_PHASE9_PRESSING_CAPTURE_NOT_INSTALLED` instead of failing mid-scan.

## 4. Procedures

### 4.1 Internet outage: cloud → LAN

1. Confirm the outage is real (WAN down, not a TLS or cloud HTTP error).
2. DBA fences the cloud database (`phase7_writer.state.mode = 'fenced'`) or, if
   the cloud is unreachable, records that the cloud is down and that no cloud
   writer can be reached.
3. DBA opens LAN epoch N+1 on the LAN database and sets
   `FACTORY_EDGE_WRITE_MODE=lan-primary` with the matching
   `FACTORY_EDGE_WRITER_EPOCH` and `FACTORY_EDGE_BASELINE_SHA256`.
4. Restart the LAN app; check `GET /api/edge/status` shows `lan-primary`.
5. Laptops switch to the LAN origin (the LAN badge shows which server they use).

### 4.2 During the outage

- Pressing workers keep scanning with their existing assignment. Unsupported
  actions return a clear refusal; nothing is queued that cannot be replayed.
- `node scripts/edge/factory-handover-preflight.mjs status` shows captured,
  staged, applied and pending counts per stream at any time.
- Restarting or powering off the LAN server is data-safe: evidence is committed
  with the business row. A refreshed browser either sees the committed scan
  (and gets the same receipt on retry with the same request ID) or the rolled
  back transaction left nothing behind.

### 4.3 Internet back: LAN → cloud handover

1. **Freeze the LAN:** set `FACTORY_EDGE_WRITE_MODE=read-only` (remove the epoch
   and ACK) and restart. No new LAN business writes can commit.
2. **Open the cloud epoch:** DBA sets cloud `phase7_writer.state` to
   `cloud-primary` epoch N+2. Keep `FACTORY_CLOUD_WRITE_MODE=fenced` so users
   cannot write through HTTP yet, and enable `FACTORY_SYNC_RECEIVE_ENABLED=1`.
3. **Stage:** on the LAN run `node scripts/edge/send-voucher-outbox.mjs` and
   `node scripts/edge/relay-event-outbox.mjs`. Both are idempotent; rerun after
   any network error.
4. **Apply:** on the cloud, with the Phase 8/9 operator variables set,
   - `node --import tsx server/edge/stagedVoucherOperatorApply.ts <sequence>` per voucher;
   - `node --import tsx server/edge/eventStreamOperatorApply.ts apply pressing`.
   The event apply stops at the first conflict (see §4.4).
5. **Receipts:** enable `FACTORY_PHASE8_RECEIPTS_ENABLED=1` and
   `FACTORY_PHASE9_RECEIPTS_ENABLED=1`, then rerun the LAN relays and
   `scripts/edge/fetch-applied-receipts.mjs`. Only receipts that match the local
   immutable evidence are recorded.
6. **Preflight:** `node scripts/edge/factory-handover-preflight.mjs handover`
   must exit 0 (every LAN operation has a verified applied or operator-rejected
   cloud receipt).
7. **Reconcile** (see §5), then set `FACTORY_CLOUD_WRITE_MODE=primary`, disable
   the apply flags, and move laptops back to the cloud.

### 4.4 Conflicts

A conflict means the cloud disagrees with a LAN event — for example the cloud
already holds a different scan of the same bale, the machine/assignment/bale
no longer matches, or the worker lost access before reconciliation. The apply
transaction rolls back, the conflict is written to
`factory_edge_event_conflicts`, and the stream stays blocked at that sequence.

- **On screen (cloud operator console):** start a cloud instance with the same
  settings as the apply (`FACTORY_SYNC_RECEIVE_ENABLED=1`,
  `FACTORY_PHASE9_APPLY_ENABLED=1`, the apply acknowledgement, site, company,
  baseline and cloud epoch, and the database fence settings). An Admin or
  Developer of the approved company sees **Held offline records** in the
  Offline panel: each held record with its reason, **Approve** (only where the
  rules allow it) and **Reject**. Both need the user's password again and a
  reason of at least 10 characters. The decision is written by the DBA-owned
  function `factory_edge_operator_decide_conflict`, which re-checks the user.
  On an ordinary cloud instance the panel does not appear
  (`EDGE_OPERATOR_CONSOLE_DISABLED`). The command-line steps below do the same.
- Inspect: `node --import tsx server/edge/eventStreamOperatorApply.ts status` and the
  conflict row's `code`/`detail`.
- Decide: `node --import tsx server/edge/eventStreamOperatorApply.ts reject
  <stream> <sequence> <reviewer-username> "<reason, at least 10 characters>"`.
  The reviewer must be an active **Admin or Developer** user of the company;
  any other username is refused (`PHASE9_REVIEWER_NOT_AUTHORIZED`).
- Re-run `apply <stream>`: the sequence receives an immutable
  `rejected-conflict` receipt and the stream continues. The cloud record is
  never overwritten; if the LAN fact must still be recorded, enter it again in
  the cloud as a new, normal transaction.
- **Approve instead (stock, POS, receiving and attachments):** a stock movement held as
  `PHASE9_STOCK_WOULD_GO_NEGATIVE` (for example a physical count proves the
  LAN issue happened and a cloud receipt is late) can be applied anyway with
  `... eventStreamOperatorApply.ts approve stock <sequence> <reviewer-username>
  "<reason>"`, then `apply stock`. Only conflict codes a stream declares
  overridable can be approved (`PHASE9_CONFLICT_NOT_OVERRIDABLE` otherwise);
  a missing item or location, revoked access or a diverged replay can only be
  rejected. Every other check still runs on the approved apply. For POS, a
  sale held as `PHASE9_POS_STOCK_WOULD_GO_NEGATIVE` or
  `PHASE9_POS_CASH_ACCOUNT_CHANGED` can be approved with `approve pos ...`.
  A receipt held as `PHASE9_RECEIVING_ORDER_CHANGED` can be approved with
  `approve receiving ...`; the cloud then receives its current order
  quantities. A file held as `PHASE9_ATTACHMENT_FOLDER_MISSING` can be
  approved with `approve attachments ...`; it is stored at the top level.
- A record dated in an accounting period the cloud has closed is held as
  `PHASE9_PERIOD_CLOSED` (payments, stock, transfers, receiving) or as the
  stream's own refusal code (payment and transfer edits); it can only be
  rejected. Re-enter the fact in the cloud in an open period.
- An attachment record waits (no conflict, `PHASE9_ATTACHMENT_FILE_NOT_STAGED`)
  until the relay has uploaded its bytes; re-run the relay, then `apply
  attachments`. The relay checks each file against its recorded SHA-256 before
  sending and logs the cloud's acknowledgement, so a file is sent once.
- POS replays run through the normal sale service in its own transaction;
  exactly-once comes from the sale's `clientSaleId` (the LAN operation id), so
  an apply interrupted after the sale committed is reported as
  `already-present` on the next run, never posted twice.

### 4.5 Pause and resume delivery

The LAN report and relay controls cover the entire site, not one company.
Before enabling their HTTP access, the deployment owner must approve the company
whose Admin/Owner users are authorized for that site's full evidence and controls.
Set `EDGE_SITE_OPERATOR_COMPANY_ID` in the private LAN deployment environment
(mapped to `FACTORY_EDGE_SITE_OPERATOR_COMPANY_ID` by Compose). An unset value
keeps the HTTP panel and pause/resume disabled; the DBA/CLI path remains available.
The active session and resolved permission company must both match the configured
company. Never copy a company ID from an unrelated deployment or approve a company
whose operators lack site-wide authority.

On the factory server, an approved Admin or Owner presses **Pause delivery** (or
**Resume delivery**) in the Offline panel and gives a reason and their
password. The DBA-owned function `factory_edge_operator_sync_control` checks the
user and appends a `pause` or `resume` row, with the user's name and reason, to
`factory_edge_sync_control_log` (`recordPhase10SyncControl` in
`server/edge/syncControl.mjs` remains the DBA path). While paused, both
relays transmit nothing; evidence is untouched. Use it during cloud incidents,
restores or audits.

### 4.6 Backup, restore and disaster recovery

- Take encrypted LAN backups with `deploy/lan/backup-encrypted.sh` (database and
  uploads, `age`-encrypted). Schedule them at least hourly during an outage.
- Restore only into a **new** database
  (`deploy/lan/rehearse-encrypted-bootstrap.sh`); never in place.
- After restoring a LAN backup, rerun the relays: staging and receipts are
  idempotent, so already-delivered events are not re-sent or duplicated, and
  any events newer than the cloud cursor are staged normally. The drill test
  proves this with a restored database copy.
- If the LAN server is lost entirely, everything that reached `staged` is safe
  in the cloud inbox; anything only captured locally since the last backup is
  lost with the hardware. Keep the backup interval short for that reason.

## 5. Reconciliation checks after handover

Run on the LAN after receipts are fetched:

```sql
-- every captured scan has exactly one verified cloud outcome
SELECT count(*) AS captured, count(r.sequence) AS with_receipt
  FROM factory_edge_pressing_outbox o
  LEFT JOIN factory_edge_event_applied_receipts r
    ON r.site_id = o.site_id AND r.stream = 'pressing'
   AND r.sequence = o.sequence AND r.operation_id = o.operation_id;
```

Run on the cloud: each `cloud-applied` pressing receipt maps to exactly one
non-voided `factory_pressing_confirmations` row with the same `request_id`, and
no request ID or active bale appears twice. Voucher reconciliation follows
[factory-lan-edge.md](factory-lan-edge.md) (Phase 8).

## 6. Monitoring

| Signal | Command / endpoint | Alert when |
|---|---|---|
| LAN mode and data proof | `GET /api/edge/status` | mode/writeMode not as planned |
| Per-operation state | `GET /api/edge/status?operationId=<uuid>` (authenticated) | `conflict` |
| LAN backlog | `factory-handover-preflight.mjs status`, or `GET /api/edge/operator/status` (LAN, explicitly approved site-operator company Admin/Owner; also shown in the Offline panel as "Factory server sync status") | `pendingTotal` grows during WAN-up time |
| Cloud streams | `eventStreamOperatorApply.ts status` | `openConflicts > 0` |
| Relay paused | `relayPaused: true` in the preflight report | paused longer than planned |

## 7. Verification evidence

Automated on disposable PostgreSQL (`tests/offline-pressing-sync-drill.test.ts`,
`tests/offline-postgres.test.mjs`, `tests/offline-pressing-postgres.test.ts`)
and in unit/contract suites run by the offline Phase 8/9 workflows:

| Scenario | Evidence |
|---|---|
| Normal connection / cloud authority | Phase 7 fence + restricted-role proof in apply |
| Sudden disconnection | relay WAN-down step: nothing recorded, rerun succeeds |
| Several laptops at once | concurrent capture from three clients: gapless sequences |
| Many simultaneous transactions | same; advisory-lock ordered capture |
| LAN server restart | restored database copy resumes without re-staging |
| Browser refresh mid-transaction | rolled-back capture leaves no evidence and no gap |
| Cloud outage | staging refused ⇒ nothing marked staged; rerun later |
| Reconnection | relay stages all pending events in order |
| Interrupted sync | interrupted apply rolls back business rows, receipt and cursor |
| Duplicate sync attempts | repeated relays stage 0; repeated apply replays the stored receipt |
| Lost acknowledgements | lost stage ACK and lost apply ACK, both without duplicates |
| Conflicting stock-type update | cloud already holds the bale scan ⇒ conflict, blocked, decided |
| Conflicting financial transaction | Phase 8: divergent replay and missing predecessor refused |
| Expired/revoked access | worker removed before apply ⇒ `PHASE9_ACTOR_ACCESS_REVOKED`; Phase 8 role revocation |
| Company switching / isolation | tenant FK on capture, relabelled evidence refused, approved-company check |
| Failed DB transaction | capture rollback test; apply rollback test |
| Backup and restore | restored LAN copy relays idempotently |
| Server shutdown/reactivation | same as restart; evidence committed with the business row |
| Authority handover | stale epoch refused (`PHASE9_CLOUD_WRITER_FENCE_UNVERIFIED`) |
| Full reconciliation | drill's final LAN/cloud reconciliation and handover preflight |

These are database-level drills. They do not replace the hardware drills in
the Phase 6 certification matrix (real WAN cut, power loss, two physical
laptops), which remain release gates.

## 8. Release gates that remain open

- Phase 7: trusted cloud→LAN baseline restore, live restricted runtime role and
  migration/DDL split on cloud and LAN, managed-Postgres event-trigger review.
- Real factory hardware drills (Phase 6 matrix) on the exact release commit.
- Independent security and database review; owner/operator sign-off.
- Coverage beyond vouchers and pressing (see §2) if those workflows must work
  during an outage.

Until then keep `OFFLINE_MODE_ENABLED=false`, `FACTORY_EDGE_WRITE_MODE=read-only`
and every `FACTORY_PHASE8_*` / `FACTORY_PHASE9_*` flag unset in production.
