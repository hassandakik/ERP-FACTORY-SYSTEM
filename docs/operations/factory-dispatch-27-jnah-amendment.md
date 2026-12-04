# Factory dispatch 27: reviewed one-time amendment

The ordinary loading price edit stays locked because trip 26 is financially posted
on the same order. This amendment does not edit the signed physical manifest,
order bale rows, trip 26, existing voucher lines, or anything in Jnah. It keeps
prior evidence, uses the existing reversal and posting services, carries forward
the original charges, and attaches the six corrected selling prices to the new
frozen financial revision and audit record. This is not a generalized unlock.

The operation verifies the previously offloaded USD purchase and checks the
Jnah payable read-only before and after the Factory transaction. It refuses a
stale original or a changed Factory balance; the original accounting date and
closed-period rules apply. A final expected-balance check is inside the Factory
transaction, before commit. Do not retry blindly if the post-commit read fails.

Release gates: full repository checks and same-commit Main Certification, then
qualify the complete transaction against a disposable production-like copy,
including refusal/replay, rollback, an untouched sibling and Jnah, an amended
posted trip invoice, ledger equality, and downstream order reconciliation.
The default command `npx tsx scripts/repair-factory-jnah-dispatch-27.ts` is a
read-only preflight. Only an authorized maintenance operator should apply using
the exact confirmation token in the script after all gates pass. Do not apply
this patch on a live checkout prior to release qualification.

## Explicit production maintenance activation

The CLI and optional startup runner call the same serializable repair service. The default is off. The runner accepts only the production HMD SYSTEM service and its verified database, keeps the six original bale identities and source hashes, and verifies unchanged Factory stock, signed dispatches, and original voucher evidence inside the transaction. It uses the standard tenant scope, posting engine, period controls, reversal, and reposting; no database guard or company access rule is disabled.

For a read-only baseline preview set `FACTORY_JNAH27_REPAIR_MODE=preflight`. For the specifically authorized repair set `FACTORY_JNAH27_REPAIR_MODE=apply` and `FACTORY_JNAH27_REPAIR_CONFIRMATION=FACTORY12_ORDER259_TRIP27_REV1_USD520` on that service before deployment. Set mode back to `off` after verifying `JNAH27_REPAIR_RESULT`, the new financial revision, both balances, and preservation fingerprints. A refusal logs `JNAH27_REPAIR_REQUIRES_REVIEW`; do not retry without inspecting whether the transaction committed.

Preflight is a baseline preview, not certification of every later posting guard. On December 4 the owner explicitly requested direct application and merge without CI. No GitHub certification or disposable-database rehearsal is claimed by this path. The earlier same-day receipt check now distinguishes receipts created before the dispatch posting from later or backdated credits, while linked order settlements and ERP exports remain guarded.

