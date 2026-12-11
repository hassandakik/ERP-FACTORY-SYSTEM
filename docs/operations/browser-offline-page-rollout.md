# Browser offline saved pages: release and rollback

The saved-pages rollout uses two independent settings, both off by default:

- `OFFLINE_BROWSER_PAGE_READS_ENABLED=1` lets the access boundary mark eligible and already authorized reads for offline use.
- `VITE_OFFLINE_PAGE_READS_ENABLED=1` exposes Offline data, encrypted device preparation, saved responses, and the separate read-only workspace when reopening offline. Changing it requires a frontend rebuild.

Leave the legacy full offline posting toggle and PC/LAN sync flags unchanged. The live, separately enabled POS cash feature retains its own date, company, role, till, and duplicate-posting controls.

Use Offline data while online, choose a passphrase, and prepare each company on each device. Offline pages can use only current encrypted snapshots of supported representations. An unvisited route, an unsaved date/filter, uncached assets, or an expired vault can still be unavailable. Reopening without an Internet connection uses a read-only saved workspace, not the normal posting screens. Permissions, settings, attachments, live integrations, and writes are not made available by enabling page reads.

For rollout qualification, verify at least one real screen and distinct date/filter presentations in each in-scope app mode against disposable fixtures; then repeat reload, offline unlock, locked vault, role/company change and reconnect. A nonempty saved result must match the authorized online result, and unavailable results must not look like successful empty collections. Do not use real company data in the pilot. Restore both page-read settings to zero and rebuild for rollback without touching the two existing POS cash settings.

## Offline browser regression coverage

The cache key excludes per-request tracing IDs, but keeps URL pagination, date, screen and representation headers. A repeat request while disconnected must return the same authorized data, including pagination metadata; a different unsaved page is not substituted. Prepared public app assets are retained in a separate service-worker cache so ordinary asset eviction does not prevent the saved workspace from opening. No business response is stored in Cache Storage.

On reload with the device offline, a paused live-auth query is not a reason to hide the read-only saved workspace. A confirmed sign-out still takes precedence. Company switching from the live shell is disabled during disconnection; use the encrypted saved-workspace chooser, which requires each company's own prepared ticket.

## Full-coverage release decision

The reviewed background catalog is a limited download list, not an app route
manifest. A completed refresh only means the reviewed requests in that run
were saved. A capped run must report the number of known downloads omitted.
Supplier Partner and other unlisted modes have no background catalog.

Do not enable these flags as a full ERP offline release on this evidence. The
cold-start workspace shows saved responses, not the normal application pages.
An ordinary route may need additional lazy assets, header/date/filter variants,
or protected data not present in the snapshot. Arbitrary uncached data cannot
be read during a network outage. Each company must be encrypted and prepared
while signed in online; one company's ticket must not open another company's
data or change the live session.

To qualify the full read experience, enumerate actual route dependencies per
mode and role; classify each as prepared, online-only, or incomplete; and run
the normal pages against nonempty, multi-page fixtures for every claimed route.
Cover fresh launch and reload, same-device offline company switching,
pagination, expiry, storage eviction, sign-out and reconnection. Record the
coverage denominator and exclusions before changing HMD. Transaction capture
and reconciliation are a separate release gate; a saved draft or cache hit
does not prove a successful posting.

The saved-workspace write guard stays active while the workspace is open,
including when it is locked, switching between companies, or its ticket
expires. It blocks both ordinary API writes and the direct voucher/POS
capture paths before a new outbox item can be created. This is not a normal
ERP route runner and does not make additional screens available offline.

### First normal-URL read-only route: ERP Stock Query

While connected, prepare the company and unlock its vault. Open Stock → Query
and visit the directory pages you want saved. On a cold offline browser launch,
open `/stock?tab=query` (or `/stock-query`), then select the saved company and
unlock its vault. The route renders the same responsive results component used
by online Stock Query, without mounting the authenticated ERP workspace, making
business requests, or offering edits and drilldowns.

This first route uses only explicitly saved directory responses for the exact
search and page size, with no column filters. An unavailable page is labeled
unsaved rather than replaced with another result. Other normal routes, new
filter combinations, and loading data for all companies are not part of this
increment. No offline write support or activation is added.

### Offline route navigation: Stock Query and Daybook

While the saved company is unlocked, use the offline navigation to switch
between Stock Query and Daybook at their normal URLs. Daybook reopens only
captured, unfiltered paginated ranges for that company. Its saved voucher and
offload rows keep the original order, type, reference, date and narration.
Amounts, totals, original document details and edits remain online in this
increment. A missing or expired range is not substituted by a different date.
