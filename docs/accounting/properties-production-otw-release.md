# Direct production OTW cutover

## Scope

Properties becomes the purchasing parent for Lubumbashi, Beira, Kinshasa, Mali,
and Zambia. The existing transaction requires the exact full-group reviewed
baseline, parent and OTW plan digests, and dedicated trading account setup.
The reviewed production constants are 122 unreceived containers, USD
5,638,609.13, 21 transferred suppliers, 2 retained supplier identities, 577
original PO references and 11,100 original PO lines. The PO reference coverage is
444 archived POs, 122 existing destination POs converted, and 11 Golden Coast
POs retained untouched. Compare the exact converted and archived PO identities
against the transaction's original evidence; the archive count alone is not the
protected scope. The unchanged history check remains required.

## Operator workflow

1. Use the existing production service and sign in as Developer.
2. Select Properties and the former ERP parent; capture and complete the full-group review.
3. In 3B click **Transfer all 122 OTW containers**.

The deployment owner requested direct Developer execution without a backup gate,
independent signed approval, a typed phrase or a separate test database. The
four former PROPERTIES_PRODUCTION_OTW_* approval environment variables are not
required. Do not change DATABASE_URL or enable the isolated-test switch.

A current recoverable backup is strongly recommended but is not a software
precondition. The durable receipt records the authenticated operator and
transaction revalidation, not an independently verified backup or approval.

## Preserved checks

The server requires active Developer authority, authorized company scope, the
configured primary production database and its non-bypass RLS database role.
The existing serializable transaction, advisory lock, full reviewed plan and
baseline revalidation, duplicate prevention, original vouchers and history,
supplier and line counts, independent consolidation, and canonical Group Net
Position parity checks remain mandatory. A mismatching review or accounting
result aborts and rolls back. Permanent success is recorded in the existing
database-bound receipt; a committed transfer cannot be repeated.

The optional exact review download is read-only. No automatic transfer happens
on deployment or page load. If the response is uncertain, check permanent status
before doing anything else. There is no browser undo for a successful transfer;
any later compensating operation needs separate accounting review.

## Release verification

The direct authorization policy does not establish that the application or
production-sized cutover has passed CI, migration checks or independent
rehearsal. Verify the candidate before deploying. The previous mandatory
offline-signature and restored-backup gate has been removed at owner request;
this does not claim that recovery has been tested.
