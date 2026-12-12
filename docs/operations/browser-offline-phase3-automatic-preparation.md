# Browser offline Phase 3 — automatic preparation and freshness

Branch: feature/offline-phase3-auto-preparation. Based on the Phase 2 browser
read-coverage branch, not the live deployment. Phase 1 remains on hold:
OFFLINE_MODE_ENABLED=false. No production flags, financial posting paths, Render
services or database migrations are changed.

## What the development implementation does

- After one online passphrase preparation/unlock, the authenticated workspace
  starts a scoped, foreground automatic preparation scheduler. No passphrase
  is stored, no unlock bypass, no session impersonation or automatic company
  switch.
- A live identity verification precedes background requests; changes to the
  user, company role or assignment revoke the cache. Live permission refusals
  never become cached success. Requests use the original network transport,
  and server-authorized response headers identify the exact user/company.
- A reviewed catalog seeds business JSON requests before their pages are
  visited, covering ERP stock, parties, vouchers, daybook, tracking and net
  position; Factory production and accounting; Retail/POS; Properties
  accounting and rentals. Zambia uses the ERP catalog. Stored exact filter/date
  variants may refresh only if the route, page, query keys and headers pass
  the reviewed catalog policy.
- A complete core generation is downloaded and renewed using the same unlocked
  non-extractable key, normally after an hour. Pagination must be complete.
  Failed or partial downloads never renew stale data or replace the previous
  valid generation. The renewal is compare-and-swap inside an IndexedDB
  transaction. The existing maximum grant age remains 24 hours after a
  successfully completed live generation; page snapshots have their own
  original expiry and are never extended without another live response.
- Background runs normally every 30 minutes; failures retry after five minutes.
  Reconnection, unlocking and manual Refresh now wake the scheduler. Hidden
  tabs, logout, a different company, vault lock, and a lost connection stop
  in-flight preparation. Browser lock where available prevents simultaneous
  same-actor background jobs.
- Core refresh is limited to 80 network reads, 8 MiB per response, 32 MiB per
  core run; page refresh is limited to 50 requests and the existing per-entry
  and aggregate cache budgets. A run stops after five minutes. Large/denied
  datasets are not represented as fully downloaded.
- The Offline Device Preparation panel displays actual saved response counts,
  last page download, pause/resume and Refresh now. A denied non-shared core
  dataset not previously stored may be excluded from initial preparation;
  a previously prepared dataset now denied revokes the old grant.

## Boundaries / acceptance still required

This is implementation, not a completed production acceptance exercise.
Only the currently selected and online-verified company is refreshed; other
companies are prepared individually when selected and unlocked. Automatic
multi-company switching/preparation, secure offline reopening, complete lazy
asset preloading and broader offline access belong to later work. Unreviewed
GETs, arbitrary historical filters, records never requested, cross-company
reads, different pinned companies, binaries, integrations and restricted
permissions remain outside the proactive catalog. A seeded response is not a
guarantee that every dependency of that screen is available offline. Real
browser, database, TypeScript, CI and Render tests were not run for this
change. Do not activate production until the integrated release is tested.
