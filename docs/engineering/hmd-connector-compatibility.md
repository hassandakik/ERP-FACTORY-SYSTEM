# HMD connector compatibility

This is a CI-only static compatibility gate. It pins the connector's reviewed source inventory and checks ERP route, page and permission source hashes plus the exact reviewed route deltas. It consumes JSON data only and does not execute external connector code, start the ERP, grant permissions, or connect to a database. The aggregate required PR context must fail if this job fails. For changes affecting the pinned source inventory, update the connector first, verify its evidence, then update the immutable pin in this repository. An unrelated ratchet section may change without a new pin; the route delta section must still reconcile exactly. Changes to handler business semantics not covered by the hashes require the separate per-operation contract review and tests. A green static gate is not permission or production certification. No deployment or runtime setting is modified by this PR.

### Excel-linked offload correction (2026-12-22)

The privileged ERP offload screen's existing receiving-company `toggle-optional`
route now admits a narrow permanent reversal for an Excel-imported Inventory/GIT
receipt with zero local charges, zero per-item settlement variance, exact stock
post-images and no subsequent inventory use, sale, cost revision or re-date.
The original date must remain open. Pure status-only suspend/restore pairs are
allowed; the original receipt, supplier purchase and cash history remain
immutable. Existing paired PO edits and the normal receiving route are reused.
Non-tool exclusion: this interactive correction is not exposed by the HMD
connector. The connector's independently contracted historical receipt reversal
still uses the original v1 verifier defaults and committed historical lifecycle
authority. No route registration, permission declaration, connector API
operation or pin changes are required; no connector tool is activated.
