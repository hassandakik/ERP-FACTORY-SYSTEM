# Phase 6: permanent transfer on a disposable test copy

The historical OTW transfer can now be committed on an explicitly configured isolated test database. The normal production release remains disabled. This is not a production activation or a substitute for the production-sized rollback rehearsal and release evidence.

## Enable the test service only

1. Verify that the service's DATABASE_URL connects to a separate disposable copy. Compare its actual current_database() with the original source database. Verify the test backup and keep it outside the copy. Do not point the service at production.
2. Use a sufficiently sized instance (2 GiB RAM recommended) and disable test schedulers/external integrations and other writers during the transfer.
3. Set the following environment variables on the isolated test service, never on the production service:

```dotenv
PROPERTIES_TEST_CUTOVER_ENABLE=COMMIT_ISOLATED_TEST_ONLY
PROPERTIES_TEST_CUTOVER_DATABASE=<exact isolated database name>
PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE=<exact original database name>
```

The configured DATABASE_URL must contain the same exact test database name, and the live SQL connection must independently return that name. The source name must differ. NODE_ENV=test alone does not enable this HTTP commit.

## Review and commit

- Log in as an active Developer, select Properties, and open Import PO / Review existing POs.
- Select the original parent and capture a fresh test accounting baseline. Review and freeze supplier decisions, including explicit retained supplier-partner decisions. Use the complete group scope, not a partial selection.
- Preview the historical OTW transfer with reviewed costs, original parent-journal evidence, preserved source article/PO identities and the complete supplier disposition. Preview the parent cutover and dedicated account setup. Both must use the same baseline.
- The revised preview keeps original stock codes, copies existing aliases, and maps the original stock group by code and name. This includes Kinshasa items whose name and group are 3AP but whose stock code begins with EG. Do not edit destination stock codes to match group prefixes. No HST codes are generated. New Properties items start at zero opening balances; a reviewed existing mapping keeps the original code searchable as an alias. Code, alias and group conflicts are held for review. Refresh the baseline and rebuild both plans after upgrading; previous plans are not approvals for the revised mappings.
- In Phase 6, check the authorized test database name, the exact container count and cost (the test snapshot can differ from production), enter the independently verified test backup reference and dedicated-account approval evidence, and type TRANSFER OTW ON TEST DATABASE.
- The service rechecks the original plan digests and the exact current OTW scope, provisions dedicated accounts, executes the complete supplier/OTW/parent transaction, forces deferred integrity constraints, and runs an independent consolidated GL report on the same connection. It will not commit any held or unbalanced transfer. Previously received, sold, deleted, linked and retained supplier-partner container history is fingerprinted and protected.
- A successful response and immutable audit event prove the test transaction committed. Download the result. Reopen Check test transfer status if the response was interrupted. The same exact request is replay-safe; a different request for an already committed group is refused.
- The test backup reference is an operator attestation, not automatic backup verification. A permanent test commit cannot be undone by clicking a browser rollback. Restore the verified test backup to repeat the exercise. Never restore it over production.

## Production

Keep the test flag absent on production. No production commit endpoint is enabled without the explicit test configuration. A production cutover still requires complete CI, independent production-sized rehearsal, approved fresh baseline, backup and restore verification, release approvals, and a separately reviewed production activation mechanism.
