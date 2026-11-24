# Phase 6 — Notification history

The bell defaults to Unread. History includes read and unread notifications and retains category tabs.
The intercompany pending-request tab retains its existing approval and dismissal behavior.

The existing GET /api/notifications returns an array. Optional history=true orders by descending
notification ID; beforeId is an exclusive cursor in that mode. The API validates query parameters
and limits page size to 100. The UI requests 31 rows, displays 30, and uses the final visible ID
to navigate older pages; the newer button restores prior cursors. New inserts do not shift older
pages. History is ordered by insertion ID, not event timestamp. Legacy requests retain timestamp order.
Both modes remain scoped to the authenticated recipient and active company.
Push clicks open History so previously read alerts remain discoverable. Unread badge behavior
and company-wide personal mark-all-read behavior are unchanged.

No new database migration or production configuration is required.
