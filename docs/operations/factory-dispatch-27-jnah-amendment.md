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
