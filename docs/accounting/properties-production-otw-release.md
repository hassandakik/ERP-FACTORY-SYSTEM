# Production OTW cutover: release qualification

**Status:** Branch-only until full qualification and separate owner approval. Do not
merge, deploy, enable production execution, or use the isolated-test flag on
production during qualification.

## Scope to reverify

Properties becomes the purchasing parent for Lubumbashi, Beira, Kinshasa, Mali,
and Zambia. Verify the exact reviewed container and original PO identities, not
only the following totals:

| Control | Reviewed scope |
| --- | ---: |
| Unreceived OTW containers | 122 |
| Original PO lines | 11,100 |
| Landed cost, USD | 5,570,809.89 |
| Separate suppliers transferred | 21 |
| GC supplier identities retained | 2 |
| Protected historical PO references | 577 |

Retain GC under its original parent. Verify original voucher identities and
entries, original stock and alias identities, PO references, cash, opening
balances, offloaded history and both the consolidated trial balance and group
Net Position. Compare the ledger on the actual accounting date selected for
execution. The December 7 ECS charge changes credit totals relative to the
December 6 report; never post a balancing entry to make two different dates agree.

## Required before approval

1. Freeze the candidate SHA, verify its migrations and full CI, and record the
   exact validation outputs. A targeted Buildkite run or the prior demo transfer
   is not full CI or a substitute for the restored production-sized rehearsal.
2. Retain a fresh encrypted backup and its checksum in owner-controlled storage.
   Restore it into a separate PostgreSQL instance with outbound integrations
   stopped. Record source/restore identities and independently check the
   restored schema, scope and accounting before using the backup as proof.
   Never copy an export URL, connection string, signer private key, backup bytes
   or detailed journal data into GitHub, CI logs, or the review UI.
3. On the separate restore, reproduce baseline capture and full review twice
   without intervening writes. Then change one in-scope value and ensure old
   review evidence is rejected with the entered draft proofs retained.
4. Exercise the commit entry point against disposable PostgreSQL data only:
   - missing, invalid, expired, wrong-database, wrong-release, and replayed approval;
   - one missing, duplicated, or changed container in the signed scope;
   - failure after creating trade records, after supplier transfer, after parent
     changes, and inside canonical accounting reconciliation;
   - concurrent attempts; interrupted response followed by permanent status;
   - rollback restores exact baseline, including absent commit receipt;
   - successful commit preserves original records and writes exactly one durable
     receipt. Re-read canonical reports and reconcile independently.
5. Rehearse the complete fresh 122-container restore under rollback and verify
   the exact original baseline afterward. Keep before, during and after evidence
   and verify the backup can be restored again without touching live.
6. Present the qualified SHA, rehearsal evidence, approved posting date, scope
   and rollback plan for separate owner approval. Issue an execution
   authorization only after this review, out of band. Do not reuse demo proofs,
   an expired approval, or an old baseline digest.

## Operating stop conditions

A mismatching container ID, journal, supplier or account mapping, changed date
or scope, expired review, disabled configuration, unverifiable backup, closed
period, or reconciliation difference is a stop condition, not authority to
change production settings or bypass the test protections. Do not retry a
request with an uncertain result: read permanent status first. A committed
transfer has no browser undo; a later compensating operation requires its own
review and approval.

## Exact offline signing procedure (do not arm the service during review)
- In the verified Developer session, select Properties + the approved ERP group, capture the fresh production baseline, and resolve and verify the full-group supplier/parent/OTW previews. In the separate Production OTW panel choose **Download exact production review request**. Its read-only POST validates with the same strict Zod schema as execution, excluding only the future approval ID and typed phrase, then returns the normalized reviewedBody, ERP company, Properties company, authenticated user ID, as-of date, requestDigest, scopeDigest and UTC generation time. This route remains available while production execution is locked; a digest export is not approval. Keep it private.
- Independent verifier compares that normalized request and exact row identities to the approved evidence and restored backup, verifies the accounting work, the true source DB hostname/name/system ID, real restore evidence, expected release SHA, and timestamps. Prepare the sealed manifest from the schema in propertiesProductionCutoverApproval.ts. Copy exported userId into operatorUserId, both company IDs, and exactly the requestDigest/scopeDigest. The execution form gets its approvalId from the sealed server status and uses identical review body fields; any edits to text, sorted order of the complete body, plan data, actor or fresh baseline fail closed.
- On the independently controlled signer machine only, serialize final manifest as one UTF-8 JSON line without trailing newline, e.g. `jq -c -j . approval-draft.json > approval.json`. Sign the raw bytes: `openssl pkeyutl -sign -rawin -inkey verifier-private.pem -in approval.json -out approval.sig`. Check against the independently pinned public PEM: `openssl pkeyutl -verify -rawin -pubin -inkey verifier-public.pem -in approval.json -sigfile approval.sig`. Encode signature: `xxd -p -c 256 approval.sig` (paste the single lowercase 128-hex-character output). Use the exactly signed bytes, not pretty-printed or reserialized JSON. The environment names are PROPERTIES_PRODUCTION_OTW_APPROVAL (JSON bytes), PROPERTIES_PRODUCTION_OTW_SIGNATURE (hex), and PROPERTIES_PRODUCTION_OTW_VERIFY_KEY (public PEM). The signer private key never leaves the independent verifier machine or goes to CI/runtime. Verify these values and permission compatibility in an isolated fixture, not production.
- Permanent status does not depend on current approval, secret switches or signer availability. It looks up only the stable production receipt and returns minimal public data if the current database's physical/logical source identity matches that recorded in the receipt. With no valid matching receipt, it must not claim that the transaction ran.
