# Documentation

This is the index of `docs/`. Start with the four guides at the top level; every
other current document lives in a topic subfolder below. Finished work (phase
write-ups, completion records, dated audits) lives in [`archive/`](archive/) and is
history, not reference.

The split is enforced: `npm run audit:doc-index` fails on a doc with no
classification in `config/doc-index.json`, a record filed outside the archive, a
current reference that is not linked from this page, or a bound figure that has
drifted from the config it describes.

## Start here

| Doc | What it covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the codebase fits together: runtime, request path, tenancy, accounting core, schema, offline, build |
| [ONBOARDING.md](ONBOARDING.md) | New developer setup: first run, the checks to pass before a PR, where to read next |
| [MODULE-MAP.md](MODULE-MAP.md) | Every module: where its pages, routes, services and schema live, and which doc explains it |
| [RUNBOOK.md](RUNBOOK.md) | Operating production: deploy, migrate, verify, roll back, respond to incidents |

## Using the system — [`guides/`](guides/)

End-user guides: what the system is, first login, vocabulary, worked examples.

| Doc | What it covers |
|---|---|
| [compatibility.md](guides/compatibility.md) | Supported browsers and platforms |
| [core-concepts.md](guides/core-concepts.md) | Companies, modes, tenancy, the vocabulary |
| [examples.md](guides/examples.md) | Worked examples |
| [faq.md](guides/faq.md) | Frequently asked questions |
| [getting-started.md](guides/getting-started.md) | First login through first transaction |
| [releases.md](guides/releases.md) | Release notes |
| [use-cases.md](guides/use-cases.md) | What each role does day to day |
| [what-is-this.md](guides/what-is-this.md) | What the system is, in one page |

## Notifications — [`features/`](features/)

| Doc | What it covers |
|---|---|
| [web-push-phase2.md](features/web-push-phase2.md) | Phase 2 Web Push transport, subscription lifecycle, VAPID configuration and activation limits |
| [erp-notification-phase3.md](features/erp-notification-phase3.md) | Phase 3 ERP notification events, opt-in rules, delivery boundaries and overdue-balance limitations |
| [factory-notification-phase4.md](features/factory-notification-phase4.md) | Phase 4 Factory lifecycle alerts, recipients and posting replay boundaries |
| [notification-history-phase6.md](features/notification-history-phase6.md) | Phase 6 notification history, cursor pagination and inbox states |
| [notification-push-preferences-phase5.md](features/notification-push-preferences-phase5.md) | Phase 5 company-specific personal Web Push controls for ERP, Factory and all alerts |

## Modules and features — [`modules/`](modules/)

How each business module and feature behaves today.

| Doc | What it covers |
|---|---|
| [automatic-priority-print-loading.md](modules/automatic-priority-print-loading.md) | Automatic Priority Printing & Loading: company switch, automatic loading allocation, priority-colored labels, physical bale deletion and Priority #1 recovery |
| [christmas-mode-developer-allowlist.md](modules/christmas-mode-developer-allowlist.md) | Christmas Mode: Developer-only access and per-user rollout |
| [christmas-mode-v2.md](modules/christmas-mode-v2.md) | Christmas Mode 2.0: balanced seasonal experience and per-user opt-out |
| [Stock Transfer Order charges](modules/stock-transfer-order-charges.md) | Destination cost allocation, linked liabilities, payment and posting safeguards |
| [containers-flow.md](modules/containers-flow.md) | Import shipments, PO to warehouse receipt |
| [factory-label-branding-phase-1.md](factory-label-branding-phase-1.md) | Factory label branding, phase 1: shared branded label design and company artwork settings |
| [factory-branded-bale-labels-phase-2.md](modules/factory-branded-bale-labels-phase-2.md) | Factory branded bale labels, phase 2: sticker, A4 and A5 layouts, and what still needs a physical print check |
| [factory-dual-printer-setup.md](modules/factory-dual-printer-setup.md) | Setting up separate paper and sticker printers on a factory workstation |
| [factory-container-planner.md](modules/factory-container-planner.md) | Stock Allocation V5 container planning, saved drafts, and live reconciliation |
| [factory-flow.md](modules/factory-flow.md) | Bales, production, payroll, raw materials |
| [factory-master-bales-ref-sacs-phase1.md](modules/factory-master-bales-ref-sacs-phase1.md) | Factory master bales and REF SACs, phase 1: stock foundation: masters, REF SACs, remaining weight and voids |
| [factory-master-bales-ref-sacs-phase2.md](modules/factory-master-bales-ref-sacs-phase2.md) | Factory master bales and REF SACs, phase 2: management tab in Bale Explorer |
| [factory-master-bales-ref-sacs-phase3.md](modules/factory-master-bales-ref-sacs-phase3.md) | Factory master bales and REF SACs, phase 3: atomic REF SAC generation and audited voids |
| [factory-master-bales-ref-sacs-phase4.md](modules/factory-master-bales-ref-sacs-phase4.md) | Factory master bales and REF SACs, phase 4: barcode labels and printing |
| [factory-master-bales-ref-sacs-phase5.md](modules/factory-master-bales-ref-sacs-phase5.md) | Factory master bales and REF SACs, phase 5: Factory POS sale and reversal |
| [factory-master-bales-ref-sacs-phase6.md](modules/factory-master-bales-ref-sacs-phase6.md) | Factory master bales and REF SACs, phase 6: stock, reconciliation reports and valuation |
| [factory-owner-intelligence.md](modules/factory-owner-intelligence.md) | Ten optional read-only Factory analysis features: switches, access, calculations, isolation and limits |
| [inventory-flow.md](modules/inventory-flow.md) | Stock data model and cost calculation |
| [pos-flow.md](modules/pos-flow.md) | Point of sale, including offline |
| [pressing-scan-simple-mode.md](modules/pressing-scan-simple-mode.md) | Pressing Scan simplified Ground Scan mode: the current user-based worker scan workflow |
| [priority-scan-fixed-palette-color-block.md](modules/priority-scan-fixed-palette-color-block.md) | Priority Scan fixed 11-color palette, solid color-box priority labels, legacy-color moves and saved-color print/reprint checks |
| [retail-fashion-inventory.md](modules/retail-fashion-inventory.md) | Retail fashion intake, generated barcodes and labels, scan-to-sell, barcode stock movements and reports |
| [online-retail-sack-lifecycle-implementation-status.md](online-retail-sack-lifecycle-implementation-status.md) | Sack lifecycle implementation and release status |
| [online-retail-sack-lifecycle-phase8.md](online-retail-sack-lifecycle-phase8.md) | Factory and Retail invoice reconciliation, payments and corrections |
| [online-retail-sack-lifecycle-phase9.md](online-retail-sack-lifecycle-phase9.md) | Sack profitability definitions and Excel exports |
| [online-retail-sack-lifecycle-phase10.md](online-retail-sack-lifecycle-phase10.md) | Operator permissions and regression coverage |
| [online-retail-sack-lifecycle-phase11.md](online-retail-sack-lifecycle-phase11.md) | Release verification, operator workflow and activation settings |
| [online-retail-orders-phase2.md](online-retail-orders-phase2.md) | Online Retail orders: guest checkout from the signed catalog link and its activation settings |
| [online-retail-orders-phase3.md](online-retail-orders-phase3.md) | Online Retail orders: staff WhatsApp notification for each reservation |
| [online-retail-orders-phase4.md](online-retail-orders-phase4.md) | Online Retail orders: customer WhatsApp phone verification before checkout |
| [online-retail-orders-phase5.md](online-retail-orders-phase5.md) | Online Retail orders: Retail staff order inbox and decisions |
| [online-retail-orders-phase6.md](online-retail-orders-phase6.md) | Online Retail orders: fulfilling approved orders as POS sales |

## Accounting — [`accounting/`](accounting/)

Posting, vouchers, valuation, financial close and accounting runbooks.

| Doc | What it covers |
|---|---|
| [accounting-flow.md](accounting/accounting-flow.md) | Voucher types, posting, the ledger |
| [closed-pos-period-rollout.md](accounting/closed-pos-period-rollout.md) | Permanent management lock, dated closed-period corrections (POS, payroll and advance deductions, container costs, FX journals) and rollout steps |
| [company12-october-payroll-overpayment-reporting-exclusion-20261103.md](accounting/company12-october-payroll-overpayment-reporting-exclusion-20261103.md) | Company 12: the October 2026 payroll overpayment receivable is excluded from Accounts, Analytics and management Net Position views without changing ledger totals |
| [factory-fx-agent-wallets.md](accounting/factory-fx-agent-wallets.md) | In-progress USD/EUR FX agent wallet design and review requirements |
| [kitwe-calendar-rental-correction-2026-12-02.md](accounting/kitwe-calendar-rental-correction-2026-12-02.md) | Zambia Kitwe contracts 52–53: reviewed calendar-month billing candidate, disabled until the ledger repair is confirmed |
| [factory-net-position-historical.md](accounting/factory-net-position-historical.md) | Factory Net Position as-of dates: known-at-cutoff rules, verification and history limits |
| [linked-third-party-freight.md](accounting/linked-third-party-freight.md) | Adding a third-party carrier's freight to an open linked Properties import |
| [factory-rent-open-exception.md](accounting/factory-rent-open-exception.md) | Factory Mode unresolved Warehouse 5001 November rent, preserved prepaid balance and safe-reconciliation rules |
| [factory-worker-advance-ledger-audit-2026-11-03.md](accounting/factory-worker-advance-ledger-audit-2026-11-03.md) | Factory Worker Advances production reconciliation, verified accrual repair, and residual historical exceptions |
| [financial-close-and-migrations.md](accounting/financial-close-and-migrations.md) | Period locks and production migrations |
| [group-net-position.md](accounting/group-net-position.md) | Combined What We Have, What We Owe and Net Position across active ERP companies |
| [hadi-lshi-2026-original-dated-monthly-rent-restatement-2026-11-10.md](accounting/hadi-lshi-2026-original-dated-monthly-rent-restatement-2026-11-10.md) | HADI L'SHI original-dated monthly rent restatement |
| [hadi-lshi-rent-monthwise-original-voucher-audit-2026-11-10.md](accounting/hadi-lshi-rent-monthwise-original-voucher-audit-2026-11-10.md) | HADI L'SHI rent month-by-month original voucher audit |
| [hadi-lshi-shop-rent-phase1-audit-2026-11-10.md](accounting/hadi-lshi-shop-rent-phase1-audit-2026-11-10.md) | HADI L'SHI rent source audit |
| [hadi-lshi-shop-rent-phase2-prepared-2026-11-10.md](accounting/hadi-lshi-shop-rent-phase2-prepared-2026-11-10.md) | HADI L'SHI rent prepared correction |
| [hadi-lshi-shop-rent-phase3-permanent-prevention-2026-11-10.md](accounting/hadi-lshi-shop-rent-phase3-permanent-prevention-2026-11-10.md) | HADI L'SHI rent permanent safeguards |
| [hadi-rental-unlink-preserve-history.md](accounting/hadi-rental-unlink-preserve-history.md) | HADI L'SHI: unlink shared rentals while keeping each company's existing statement unchanged |
| [historical-sales-cogs-partial-apply-runbook.md](accounting/historical-sales-cogs-partial-apply-runbook.md) | Historical sales COGS: proven-rows-only partial apply and rollback |
| [hmd-kinshasa-shop-rent-phase1-audit-2026-11-10.md](accounting/hmd-kinshasa-shop-rent-phase1-audit-2026-11-10.md) | HMD Kinshasa rent source audit |
| [hmd-kinshasa-shop-rent-phase2-execution-2026-11-10.md](accounting/hmd-kinshasa-shop-rent-phase2-execution-2026-11-10.md) | HMD Kinshasa rent execution controls |
| [hmd-kinshasa-shop-rent-phase3-reconciliation-2026-11-10.md](accounting/hmd-kinshasa-shop-rent-phase3-reconciliation-2026-11-10.md) | HMD Kinshasa rent reconciliation |
| [hmd-kinshasa-shop-rent-phase4-permanent-prevention-2026-11-10.md](accounting/hmd-kinshasa-shop-rent-phase4-permanent-prevention-2026-11-10.md) | HMD Kinshasa rent permanent safeguards |
| [inventory-cost-memory-policy.md](accounting/inventory-cost-memory-policy.md) | Cost-memory rules for the current implementation |
| [linked-third-party-freight.md](accounting/linked-third-party-freight.md) | Adding third-party freight and charges to an open linked Properties import, and how each allocation posts |
| [october-2026-paid-payroll-overlap-reclassification-20261103.md](accounting/october-2026-paid-payroll-overlap-reclassification-20261103.md) | Current safeguards and backdated accounting evidence for approved paid-payroll overlap reclassification |
| [october-2026-salary-reconciliation-20261103.md](accounting/october-2026-salary-reconciliation-20261103.md) | Read-only October payroll, paid cash and salary advances reconciliation (no journal edits) |
| [vouchers-flow.md](accounting/vouchers-flow.md) | Voucher lifecycle |

## Operations — [`operations/`](operations/)

[CI workflow ownership and validation](operations/ci-workflow-guide.md) explains required checks, functional suites, maintenance entry points, and validation limits.

Deploying, configuring, monitoring and recovering production. The factory-LAN and offline documents describe work that is not enabled in production.

| Doc | What it covers |
|---|---|
| [browser-offline-page-rollout.md](operations/browser-offline-page-rollout.md) | Browser offline saved pages: settings, release and rollback |
| [database-backup-rollback-recovery.md](operations/database-backup-rollback-recovery.md) | Backup and recovery runbook |
| [deployment.md](operations/deployment.md) | Local and production deployment |
| [external-alerting-checklist.md](operations/external-alerting-checklist.md) | Wiring health signals to a monitor |
| [performance-infrastructure-review-2026-12.md](operations/performance-infrastructure-review-2026-12.md) | Performance infrastructure review: recommendations only, and the migrations the performance release runs |
| [erp-column-filter-follow-up.md](operations/erp-column-filter-follow-up.md) | ERP Excel-style column filters: follow-up plan |
| [linked-periodic-stock-suspension-qualification.md](operations/linked-periodic-stock-suspension-qualification.md) | Linked historical-periodic offload suspension |
| [erp-column-filter-first-release-evidence.md](operations/erp-column-filter-first-release-evidence.md) | First-release filter coverage, verification evidence and rollback basis |
| [erp-column-filter-page-discovery.md](operations/erp-column-filter-page-discovery.md) | Table-level filter discovery and source boundaries |
| [erp-column-filter-rollout.md](operations/erp-column-filter-rollout.md) | Qualified filter coverage register and exclusions |
| [erp-column-filter-phase2.md](operations/erp-column-filter-phase2.md) | Shared Excel DataTable opt-in API, complete-data requirements and pilot verification |
| [factory-dispatch-27-jnah-amendment.md](operations/factory-dispatch-27-jnah-amendment.md) | One-time guarded Dispatch 27 (Jnah) price amendment: modes, gates and verification |
| [factory-running-table-rate.md](operations/factory-running-table-rate.md) | Display-only running Balance on Table rate in Factory Production: method, limits and rollback |
| [factory-lan-edge.md](operations/factory-lan-edge.md) | Phase 3 LAN server setup, trusted TLS, database cutover controls |
| [factory-lan-phase4-checkpoint-transfer.md](operations/factory-lan-phase4-checkpoint-transfer.md) | Phase 4 cloud write fence and encrypted staging; remaining sync blockers |
| [factory-lan-phase6-certification.md](operations/factory-lan-phase6-certification.md) | Phase 6 independent release gate; not yet certified |
| [browser-offline-page-rollout.md](operations/browser-offline-page-rollout.md) | Browser offline rollout |
| [online-retail-orders-phase2.md](online-retail-orders-phase2.md) | Retail checkout |
| [online-retail-orders-phase3.md](online-retail-orders-phase3.md) | Staff WhatsApp notifications |
| [online-retail-orders-phase4.md](online-retail-orders-phase4.md) | Phone verification |
| [online-retail-orders-phase5.md](online-retail-orders-phase5.md) | Staff order inbox |
| [online-retail-orders-phase6.md](online-retail-orders-phase6.md) | Approved orders to POS sales |
| [factory-offline-operations-runbook.md](operations/factory-offline-operations-runbook.md) | Phases 9–11 offline workflows, authority handover, conflicts, backup/restore, monitoring and verification evidence |
| [global-force-refresh-all-users-2026-10-28.md](operations/global-force-refresh-all-users-2026-10-28.md) | Current global force refresh all users 2026 10 28 reference |
| [offline-drills/README.md](operations/offline-drills/README.md) | Staging drills for the offline plan batches: setup, roles and the common procedure |
| [offline-drills/batch-2-stock-items.md](operations/offline-drills/batch-2-stock-items.md) | Staging drill script for batch 2 (stock item create and delete) |
| [offline-drills/batch-3-transfers-imports.md](operations/offline-drills/batch-3-transfers-imports.md) | Staging drill script for batch 3 (transfers and Excel imports) |
| [offline-drills/batch-4-payments-files.md](operations/offline-drills/batch-4-payments-files.md) | Staging drill script for batch 4 (payment edits and deletes, file renames and moves) |
| [offline-drills/drill-record-template.md](operations/offline-drills/drill-record-template.md) | Template for the signed record of each staging drill |
| [offline-drills/session-checks.md](operations/offline-drills/session-checks.md) | Checks run in every drill session: read-only laptops, old queues, operator buttons |
| [offsite-backup.md](operations/offsite-backup.md) | Encrypted database copy outside Render: setup and restore |
| [production-deployment-checklist.md](operations/production-deployment-checklist.md) | Pre-release checklist |
| [program-1-incident-response-runbook.md](operations/program-1-incident-response-runbook.md) | Incident response |
| [remote-support-phase-17-transport-resilience.md](operations/remote-support-phase-17-transport-resilience.md) | Remote-support Phase 17: binary transport with a conditional HTTP polling fallback |
| [render-production-logging.md](operations/render-production-logging.md) | Logging configuration on Render |
| [troubleshooting.md](operations/troubleshooting.md) | Common failures and fixes |
| [unification-phase2-traceability.md](operations/unification-phase2-traceability.md) | Operational unification Phase 2: shared entry points, traceability evidence and release gates |
| [unification-phase3-documents-exports.md](operations/unification-phase3-documents-exports.md) | Operational unification Phase 3: documents, exports, printing and receipts |
| [unification-phase4-business-workflows.md](operations/unification-phase4-business-workflows.md) | Operational unification Phase 4: shared business workflows and party services |
| [unification-phase5-backend-consolidation.md](operations/unification-phase5-backend-consolidation.md) | Operational unification Phase 5: backend service and API consolidation |
| [unification-phase6-cross-module-certification.md](operations/unification-phase6-cross-module-certification.md) | Operational unification Phase 6: cross-module certification gate |
| [universal-excel-report-builder-rollout.md](operations/universal-excel-report-builder-rollout.md) | Report Builder controlled rollout: default-off operator checklist for storage, delivery and acceptance gates |

## Security and permissions — [`security/`](security/)

Roles, the access manifest, Permissions V2 and the security posture.

| Doc | What it covers |
|---|---|
| [erp-test-company.md](security/erp-test-company.md) | Provisioning an isolated ERP test company and its limited tester account |
| [individual-access-overrides.md](security/individual-access-overrides.md) | Live per-person Allow / Deny on any module, page, tab, action, field or export, its hard limits (POS, Admin and Developer unchanged) and where it is enforced |
| [custom-user-types.md](security/custom-user-types.md) | Shared permission sets for Normal Users, company isolation, assignment and verification |
| [custom-route-access-phase1.md](security/custom-route-access-phase1.md) | Independent reviewed page routes and tab access |
| [custom-page-action-phase2.md](security/custom-page-action-phase2.md) | Reviewed page-action selections |
| [custom-delete-windows-phase3.md](security/custom-delete-windows-phase3.md) | Verified record deletion windows and remaining coverage |
| [custom-financial-fields-phase4.md](security/custom-financial-fields-phase4.md) | Financial field projection and limitations |
| [custom-employee-simulation-phase5.md](security/custom-employee-simulation-phase5.md) | Read-only saved employee access simulation |
| [manifest-driven-access-consolidation.md](security/manifest-driven-access-consolidation.md) | The access boundary: per-route access declarations, the one middleware that enforces them, and how to add or change a route |
| [permissions-control-center-activation.md](security/permissions-control-center-activation.md) | Create Only activation: evidence, staging procedure, rollout, rollback and monitoring |
| [permissions-control-center-admin-guide.md](security/permissions-control-center-admin-guide.md) | Shadow role/user permission editor instructions, audit review and troubleshooting |
| [permissions-control-center-phase3-route-review.md](security/permissions-control-center-phase3-route-review.md) | Create Only enforcement layers, verified creates and routes kept denied |
| [permissions-security.md](security/permissions-security.md) | Roles and permission model |
| [permissions-v2-effective-engine.md](security/permissions-v2-effective-engine.md) | Effective permission precedence, endpoints, company activation, enforcement switch and administrator safety rules |
| [permissions-v2-frontend-page-audit.md](security/permissions-v2-frontend-page-audit.md) | Generated page-by-page frontend permission gating report for View Only and Create Only |
| [permissions-v2-staging-certification.md](security/permissions-v2-staging-certification.md) | Staging migration, backup, data-integrity and rollback certification procedure and tooling |
| [phase4-main-ruleset-hardening.md](security/phase4-main-ruleset-hardening.md) | Current main ruleset security gaps, immutable dependency pinning and required administrative verification |
| [program-8b-approval-exception-workflows.md](security/program-8b-approval-exception-workflows.md) | Control model for high-risk actions |
| [raw-sql-audit.md](security/raw-sql-audit.md) | Raw SQL injection audit results and the `npm run check:raw-sql` review gate (allowlist, register, how to fix findings) |
| [write-route-access-classification.md](security/write-route-access-classification.md) | Write routes with no declared rule: why each is right, where its check lives, and the gaps that were fixed |
| [write-route-validation.md](security/write-route-validation.md) | Zod input validation on every write route: the `validateRequest` helper, strict schemas, and the `npm run audit:write-validation` gate |
| [scorecard-review-and-exceptions.md](security/scorecard-review-and-exceptions.md) | Security scorecard review and documented exceptions |
| [security-posture.md](security/security-posture.md) | Current security controls, residual risks and how the posture is measured |
| [security-privacy.md](security/security-privacy.md) | Authentication, sessions, data handling |
| [account-security-alerts.md](security/account-security-alerts.md) | Alerts to the account and chosen admins for lockouts, recovery codes, password, passkey and authenticator changes |
| [two-factor-sign-in.md](security/two-factor-sign-in.md) | Two-step verification for Owner, Admin and Developer accounts: enrolment, recovery codes, resets and keys |
| [incident-response-plan.md](security/incident-response-plan.md) | Draft security incident plan: roles, severity, containment actions, notification and review |
| [vulnerability-disclosure-policy.md](security/vulnerability-disclosure-policy.md) | How to report a vulnerability, response targets, scope and safe harbor; published at `/.well-known/security.txt` |
| [penetration-test-scope.md](security/penetration-test-scope.md) | Draft scope and rules of engagement for an external penetration test |
| [soc2-readiness.md](security/soc2-readiness.md) | Self-assessment against the SOC 2 common criteria and what the owner needs to do |
| [security-training-and-access-review.md](security/security-training-and-access-review.md) | Security training and the quarterly privileged-access review procedure |
| [permissions-v2-enforcement-readiness.md](security/permissions-v2-enforcement-readiness.md) | What `PERMISSIONS_V2_ENFORCEMENT` does, its gates, risks and the recommended order for turning it on |
| [main-ruleset-require-ci.md](security/main-ruleset-require-ci.md) | Draft `main` ruleset change that requires CI before merging and keeps release recovery working |

## Engineering — [`engineering/`](engineering/)

Working in the codebase: standards, testing, migrations and the quality programmes.

| Doc | What it covers |
|---|---|
| [api-quickstart.md](engineering/api-quickstart.md) | Calling the API |
| [audit-framework.md](engineering/audit-framework.md) | Server-side audit foundation |
| [backend-verification.md](engineering/backend-verification.md) | CI-sized backend shards, timing, and merged coverage |
| [bandwidth-cache-hardening.md](engineering/bandwidth-cache-hardening.md) | Why the caching work exists |
| [Architecture hotspots](engineering/architecture-hotspots.md) | PR #4021 audit, file scores and five cleanup phases |
| [architecture-optimization-program.md](engineering/architecture-optimization-program.md) | 12-phase architecture program: measured before/after, verification evidence, exceptions and backlog |
| [code-file-line-policy-phase1.md](engineering/code-file-line-policy-phase1.md) | ERP + Factory 300-line warning and 500-line source-code cap |
| [contributing.md](engineering/contributing.md) | Project layout and how to work in it |
| [qz-print-fast-formats.md](engineering/qz-print-fast-formats.md) | Opt-in native sticker and hybrid A4 QZ Tray formats, and qualifying them on a workstation |
| [qz-print-performance.md](engineering/qz-print-performance.md) | Continuous QZ Tray printing: the ordered print queue, failure handling and qualification evidence |
| [shared-helpers.md](engineering/shared-helpers.md) | The one shared helper for each common need; new copies fail the PR check |
| [unification-plan.md](engineering/unification-plan.md) | What is left to unify, in order, with counts and risk |
| [account-rename-resilience.md](engineering/account-rename-resilience.md) | Account rename resilience |
| [factory-zkteco-attendance.md](engineering/factory-zkteco-attendance.md) | ZKTeco attendance terminals: device registration, PIN mapping, scan intake and reviewed attendance |
| [factory-machine-attendance-rollout.md](factory-machine-attendance-rollout.md) | Rolling out machine attendance and the checks before payroll uses it |
| [fresh-start-po-revisions.md](operations/fresh-start-po-revisions.md) | Fresh start po revisions |
| [confirmation-audit-contracts-1.md](engineering/confirmation-audit-contracts-1.md) | Confirmation audit contracts 1 |
| [confirmation-audit-contracts-2.md](engineering/confirmation-audit-contracts-2.md) | Confirmation audit contracts 2 |
| [confirmation-audit-database-native-1.md](engineering/confirmation-audit-database-native-1.md) | Confirmation audit database native 1 |
| [confirmation-audit-factory-ui-1.md](engineering/confirmation-audit-factory-ui-1.md) | Confirmation audit factory ui 1 |
| [confirmation-audit-other-pages-1.md](engineering/confirmation-audit-other-pages-1.md) | Confirmation audit other pages 1 |
| [confirmation-audit-other-pages-2.md](engineering/confirmation-audit-other-pages-2.md) | Confirmation audit other pages 2 |
| [confirmation-audit-routes-1.md](engineering/confirmation-audit-routes-1.md) | Confirmation audit routes 1 |
| [confirmation-audit-routes-2.md](engineering/confirmation-audit-routes-2.md) | Confirmation audit routes 2 |
| [confirmation-audit-routes-3.md](engineering/confirmation-audit-routes-3.md) | Confirmation audit routes 3 |
| [confirmation-audit-services-1.md](engineering/confirmation-audit-services-1.md) | Confirmation audit services 1 |
| [confirmation-audit-services-2.md](engineering/confirmation-audit-services-2.md) | Confirmation audit services 2 |
| [confirmation-audit-services-3.md](engineering/confirmation-audit-services-3.md) | Confirmation audit services 3 |
| [confirmation-audit-shared-ui-1.md](engineering/confirmation-audit-shared-ui-1.md) | Confirmation audit shared ui 1 |
| [confirmation-audit-shared-ui-2.md](engineering/confirmation-audit-shared-ui-2.md) | Confirmation audit shared ui 2 |
| [confirmation-census-contracts-1.md](engineering/confirmation-census-contracts-1.md) | Confirmation census contracts 1 |
| [confirmation-census-contracts-2.md](engineering/confirmation-census-contracts-2.md) | Confirmation census contracts 2 |
| [confirmation-census-database-native-1.md](engineering/confirmation-census-database-native-1.md) | Confirmation census database native 1 |
| [confirmation-census-factory-ui-1.md](engineering/confirmation-census-factory-ui-1.md) | Confirmation census factory ui 1 |
| [confirmation-census-factory-ui-2.md](engineering/confirmation-census-factory-ui-2.md) | Confirmation census factory ui 2 |
| [confirmation-census-other-pages-1.md](engineering/confirmation-census-other-pages-1.md) | Confirmation census other pages 1 |
| [confirmation-census-other-pages-2.md](engineering/confirmation-census-other-pages-2.md) | Confirmation census other pages 2 |
| [confirmation-census-other-pages-3.md](engineering/confirmation-census-other-pages-3.md) | Confirmation census other pages 3 |
| [confirmation-census-routes-1.md](engineering/confirmation-census-routes-1.md) | Confirmation census routes 1 |
| [confirmation-census-routes-2.md](engineering/confirmation-census-routes-2.md) | Confirmation census routes 2 |
| [confirmation-census-routes-3.md](engineering/confirmation-census-routes-3.md) | Confirmation census routes 3 |
| [confirmation-census-services-1.md](engineering/confirmation-census-services-1.md) | Confirmation census services 1 |
| [confirmation-census-services-2.md](engineering/confirmation-census-services-2.md) | Confirmation census services 2 |
| [confirmation-census-services-3.md](engineering/confirmation-census-services-3.md) | Confirmation census services 3 |
| [confirmation-census-shared-ui-1.md](engineering/confirmation-census-shared-ui-1.md) | Confirmation census shared ui 1 |
| [confirmation-census-shared-ui-2.md](engineering/confirmation-census-shared-ui-2.md) | Confirmation census shared ui 2 |
| [confirmation-sweep-index.md](engineering/confirmation-sweep-index.md) | Confirmation sweep index |
| [former-properties-tenants.md](accounting/former-properties-tenants.md) | Former tenant statements and exports |
| [confirmation-simplification-program.md](engineering/confirmation-simplification-program.md) | Confirmation simplification implementation checklist and coverage status |
| [confirmation-simplification-frontend-register.md](engineering/confirmation-simplification-frontend-register.md) | Pinned frontend confirmation audit evidence and classifications |
| [confirmation-simplification-backend-register.md](engineering/confirmation-simplification-backend-register.md) | Pinned backend and shared confirmation contract evidence and classifications |
| [coverage-program.md](engineering/coverage-program.md) | Coverage targets and phases, the UI test harness, measured coverage and removal candidates |
| [database-migrations.md](engineering/database-migrations.md) | **Database migrations: the single schema authority — fresh install, adoption, authoring, deployment, recovery** |
| [dead-code-prevention.md](engineering/dead-code-prevention.md) | Route, export, retirement and dependency rules that keep dead code out, and `npm run report:dead-code` |
| [development-checklist.md](engineering/development-checklist.md) | Run before every push |
| [file-size-limits-20261113.md](engineering/file-size-limits-20261113.md) | ERP file-upload and Excel-export size limits |
| [god-file-split-program.md](engineering/god-file-split-program.md) | Splitting oversized files, and the harness that makes a split provable |
| [hmd-connector-compatibility.md](engineering/hmd-connector-compatibility.md) | CI gate pinning ERP routes, pages and permissions to the HMD connector's reviewed evidence |
| [shared-business-engines-integrity.md](engineering/shared-business-engines-integrity.md) | Shared business engines and integrity program |
| [stock-items-bandwidth-light-callers.md](engineering/stock-items-bandwidth-light-callers.md) | Lightweight stock-item payloads for voucher callers |
| [system-quality-program.md](engineering/system-quality-program.md) | Type safety, test breadth, documentation state, configuration coherence |
| [testing.md](engineering/testing.md) | Test tiers and how to run them |
| [translations.md](engineering/translations.md) | How every screen is translated to Arabic and French, and the checks that enforce it |
| [unified-date-navigation.md](engineering/unified-date-navigation.md) | Shared browsing-date controls, keyboard rules and migration contract |
| [unified-date-navigation-phase4-inventory.md](engineering/unified-date-navigation-phase4-inventory.md) | Date control dispositions and intentionally excluded write dates |
| [database-runtime-role.md](engineering/database-runtime-role.md) | The restricted erp_app database role, row security, and the production switch |
| [exchange-rate-store.md](engineering/exchange-rate-store.md) | The single exchange-rate store and how rates are read |
| [ledger-derived-daybook.md](engineering/ledger-derived-daybook.md) | Deriving the factory daybook from the ledger, and the FACTORY_DAYBOOK_SOURCE switch |
| [module-recomposition.md](engineering/module-recomposition.md) | How Payroll, POS, Location Inventory and Stock Items were split into feature modules |
| [module-recomposition-settings-vouchers-offload.md](engineering/module-recomposition-settings-vouchers-offload.md) | The same recomposition for Settings, Vouchers and container offload |
| [multi-instance.md](engineering/multi-instance.md) | Running more than one server instance: locks, schedulers and realtime |
| [Phase 5 architecture review](engineering/phase-five/README.md) | Structural review and dependency analysis |
| [qz-print-fast-formats.md](engineering/qz-print-fast-formats.md) | Faster A4 and native sticker formats for QZ Tray and how a printer qualifies for them |
| [qz-print-performance.md](engineering/qz-print-performance.md) | How continuous QZ Tray label printing queues jobs, handles failures and was measured |
| [single-masters.md](engineering/single-masters.md) | One definition per table and the shared supplier master |
| [code-shape-baseline-exception-20261210.md](engineering/code-shape-baseline-exception-20261210.md) | Function-size maxima raised after the audit merges (for review) |
| [code-shape-baseline-main-merge-20261210.md](engineering/code-shape-baseline-main-merge-20261210.md) | Code-shape and raw-literal growth taken in from the main merge, per file |

## CI — [`ci/`](ci/)

Repository and branch protection settings.

| Doc | What it covers |
|---|---|
| [branch-protection.md](ci/branch-protection.md) | Required checks on `main` |

## Navigation registries — [`navigation/`](navigation/)

Authoritative route, parent and Back/Escape contracts per shell.

| Doc | What it covers |
|---|---|
| [erp-navigation-registry.md](navigation/erp-navigation-registry.md) | Canonical ERP routes |
| [factory-navigation-registry.md](navigation/factory-navigation-registry.md) | Factory routes |
| [properties-navigation-registry.md](navigation/properties-navigation-registry.md) | Properties routes |
| [supplier-partner-navigation-registry.md](navigation/supplier-partner-navigation-registry.md) | Supplier Partner routes |

## UI and mobile — [`ui/`](ui/)

Shared UI contracts and the mobile verification checklists.

| Doc | What it covers |
|---|---|
| [desktop-responsive-acceptance.md](ui/desktop-responsive-acceptance.md) | Desktop responsive audit acceptance and native Windows 10 verification steps |
| [erp-mobile-program.md](ui/erp-mobile-program.md) | ERP phone contracts, route certification and phase status |
| [mobile-audit-2026-12-round-2.md](ui/mobile-audit-2026-12-round-2.md) | Whole-system phone audit (round 2): remaining defects, page list and plan M1–M11 |
| [mobile-audit-2026-12-round-3.md](ui/mobile-audit-2026-12-round-3.md) | Rendered phone audit (round 3, 360/320/Arabic): remaining defects per page and plan N1–N8 |
| [mobile-tablet-web-regression.md](ui/mobile-tablet-web-regression.md) | Browser regression checklist |
| [universal-responsive-pill-tabs.md](ui/universal-responsive-pill-tabs.md) | Shared pill tab component standard, migration map and verification status |
| [ux-consistency-program.md](ui/ux-consistency-program.md) | Shared responsive, translation, route-boundary, and filter-state contracts |

## Internationalisation — [`i18n/`](i18n/)

| Doc | What it covers |
|---|---|
| [README.md](i18n/README.md) | Interface language support |
| [phases-1-4-global-language-foundation.md](i18n/phases-1-4-global-language-foundation.md) | Current global language foundation and rollout contract |

## Monitoring — [`monitoring/`](monitoring/)

| Doc | What it covers |
|---|---|
| [health-metrics.md](monitoring/health-metrics.md) | Health and internal metrics endpoints |

## Audits and repair procedures — [`audits/`](audits/)

Audits and the repair procedures they define.

| Doc | What it covers |
|---|---|
| [customer-specific-logic-2026-12-14.md](audits/customer-specific-logic-2026-12-14.md) | Read-only audit of tenant-specific logic in core ERP code and which items can be made data-driven |
| [erp-phase1-financial-integrity-2026-11-11.md](audits/erp-phase1-financial-integrity-2026-11-11.md) | ERP Phase 1 financial integrity audit (stock adjustment lifecycle) |
| [erp-phase3-navigation-permissions-ux-2026-11-11.md](audits/erp-phase3-navigation-permissions-ux-2026-11-11.md) | ERP Phase 3 navigation, permissions and company page grant audit |
| [erp-phase4-confirmed-defect-remediation-2026-11-11.md](audits/erp-phase4-confirmed-defect-remediation-2026-11-11.md) | ERP Phase 4 stock transfer convergence defect remediation |
| [historical-sold-bale-cost-reconciliation-review.md](audits/historical-sold-bale-cost-reconciliation-review.md) | Review-only reconciliation of historical sold-bale costs and the guarded pre-invoice recost |
| [layering-i18n-list-limit-status-2026-12-14.md](audits/layering-i18n-list-limit-status-2026-12-14.md) | Status of audit roadmap items #9 (layering / ratchet debt) and #8 (i18n / list-limit) after a capped round of behavior-preserving fixes |
| [mali-hmd-cost-repair-procedure.md](audits/mali-hmd-cost-repair-procedure.md) | Evidence-gated MALI/HMD landed-cost, adjustment, transfer and COGS repair procedure (backend-only) |

## Factory unification — [`factory-unification/`](factory-unification/)

| Doc | What it covers |
|---|---|
| [execution-tracker.md](factory-unification/execution-tracker.md) | Factory Unification — Execution Tracker |
| [phase-1-baseline.md](factory-unification/phase-1-baseline.md) | Factory Unification — Phase 1 Source Baseline |
| [phase-1-manual-baseline-protocol.md](factory-unification/phase-1-manual-baseline-protocol.md) | Phase 1 — Manual Runtime Baseline Capture Protocol |
| [phase-2-2026-11-10-continuation.md](factory-unification/phase-2-2026-11-10-continuation.md) | Factory Unification Phase 2 continuation handoff (2026-11-10) |
| [phase-2-implementation.md](factory-unification/phase-2-implementation.md) | Factory Unification — Phase 2 Implementation Record |
| [phase-3-implementation.md](factory-unification/phase-3-implementation.md) | Factory Unification — Phase 3 Implementation Record |
| [phase-4-implementation.md](factory-unification/phase-4-implementation.md) | Factory Unification — Phase 4 Implementation Record |
| [phase-5-implementation.md](factory-unification/phase-5-implementation.md) | Factory Unification — Phase 5 Implementation Record |
| [phase-6-implementation.md](factory-unification/phase-6-implementation.md) | Factory Unification — Phase 6 Implementation Record |
| [phase-7-implementation.md](factory-unification/phase-7-implementation.md) | Factory Unification — Phase 7 Implementation Record |
| [phase-8-regression-handoff.md](factory-unification/phase-8-regression-handoff.md) | Factory Unification — Phase 8 Source Regression & Release Handoff |

## FX monetary valuation — [`fx-monetary-valuation/`](fx-monetary-valuation/)

| Doc | What it covers |
|---|---|
| [automatic-revaluation-journal.md](fx-monetary-valuation/automatic-revaluation-journal.md) | FX monetary valuation: automatic revaluation journal posted on every company rate save (cash/bank, customers, loans), what it never touches, first-run caution |
| [phase-1-source-audit.md](fx-monetary-valuation/phase-1-source-audit.md) | FX monetary valuation: four eligible categories (cash/bank, customers, loans, approved monetary assets), ownership and double-count rules, acceptance matrix |
| [phase-2-implementation.md](fx-monetary-valuation/phase-2-implementation.md) | FX monetary valuation: read-only valuation engine and `/api/accounts/multi-currency/monetary-valuation` |
| [phase-3-rate-save-refresh.md](fx-monetary-valuation/phase-3-rate-save-refresh.md) | FX monetary valuation: Settings and daily-popup rate save, cache and realtime refresh |
| [phase-5-historical-cache-audit.md](fx-monetary-valuation/phase-5-historical-cache-audit.md) | FX monetary valuation: dated rate preview, historical lock, rate-save idempotency and audit |
| [phase-6-reconciliation-release-gate.md](fx-monetary-valuation/phase-6-reconciliation-release-gate.md) | FX monetary valuation: reconciliation gates and release checklist |
| [phase-7-verification-and-fixes.md](fx-monetary-valuation/phase-7-verification-and-fixes.md) | FX monetary valuation: defects found in Phases 1–6, their fixes, executed verification and remaining release blockers |
| [zambia-fx-phase1-audit-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase1-audit-2026-11-20.md) | Zambia FX: read-only accounting and voucher audit, source-of-truth balances and duplicate display diagnosis |
| [zambia-fx-phase2-implementation-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase2-implementation-2026-11-20.md) | Zambia FX: posting guards, posted-cent calculation, regression tests and approved correction runbook |
| [zambia-fx-phase3-preflight-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase3-preflight-2026-11-20.md) | Zambia FX: administrator-only read-only correction preview and disposable database regression |
| [zambia-fx-phase4-verification-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase4-verification-2026-11-20.md) | Zambia FX: controlled correction verification, exact reversal and native-zero replacement evidence |
| [zambia-fx-phase5-sales-net-position-bridge-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase5-sales-net-position-bridge-2026-11-20.md) | Zambia FX: source-backed reconciliation of Sales cost profit, actual stock relief, revenue rounding and Net Position |
| [zambia-fx-phase6-release-verification-2026-11-20.md](fx-monetary-valuation/zambia-fx-phase6-release-verification-2026-11-20.md) | Zambia FX: release verification and sign-off for the audit, posting safeguards and correction preflight |

## Universal Excel export — [`universal-excel-export/`](universal-excel-export/)

| Doc | What it covers |
|---|---|
| [phase-1-audit.md](universal-excel-export/phase-1-audit.md) | Export inventory and import dependency audit |
| [phase-10-release-certification.md](universal-excel-export/phase-10-release-certification.md) | Final integration evidence, CI/DB/i18n gates, rollout safety and approval criteria |
| [phase-2-engine.md](universal-excel-export/phase-2-engine.md) | Shared workbook engine and compatibility contract |
| [phase-3-design.md](universal-excel-export/phase-3-design.md) | Dakzo workbook appearance and print design |
| [phase-4-smart-columns.md](universal-excel-export/phase-4-smart-columns.md) | Dynamic columns and typed values |
| [phase-5-erp-operational.md](universal-excel-export/phase-5-erp-operational.md) | ERP operational export migration and permission safeguards |
| [phase-6-factory-operational.md](universal-excel-export/phase-6-factory-operational.md) | Factory operational export migration and verification |
| [phase-7-financial.md](universal-excel-export/phase-7-financial.md) | Financial workbook migration, DR/CR, FX and accounting integrity |
| [phase-8-specialized.md](universal-excel-export/phase-8-specialized.md) | Specialized multi-sheet, formula-linked, import and large export contracts |
| [phase-9-appearance.md](universal-excel-export/phase-9-appearance.md) | Per-company Admin/Developer styling, logos, previews, privacy and role checks |

## Zambia (ZMW) — [`zambia-zmw/`](zambia-zmw/)

| Doc | What it covers |
|---|---|
| [phase-1-foundation.md](zambia-zmw/phase-1-foundation.md) | Zambia ZMW: Phase 1 baseline, rate-direction and data-preservation contract |
| [phase-2-currency-engine.md](zambia-zmw/phase-2-currency-engine.md) | Zambia ZMW: Phase 2 shared currency catalog, decimal conversion and rate-direction helpers |
| [phase-3-company-rates.md](zambia-zmw/phase-3-company-rates.md) | Zambia ZMW: Phase 3 company settings, effective-dated USD/ZMW rates and permissions |
| [phase-4-company-currency-ui.md](zambia-zmw/phase-4-company-currency-ui.md) | Zambia ZMW: Phase 4 company-aware currency context, selectors and scoped preferences |
| [phase-5-pos-and-invoices.md](zambia-zmw/phase-5-pos-and-invoices.md) | Zambia ZMW: Phase 5 POS pricing, Excel imports, credit notes and historical invoice PDFs |
| [phase-5-pos-sales-and-returns.md](zambia-zmw/phase-5-pos-sales-and-returns.md) | Zambia ZMW: Phase 5 POS sales, returns and receipt rate locking |
| [phase-6-vouchers-and-parties.md](zambia-zmw/phase-6-vouchers-and-parties.md) | Zambia ZMW: Phase 6 journals, payments, receipts and locked historical voucher edits |
| [phase-7-cash-bank-transfers.md](zambia-zmw/phase-7-cash-bank-transfers.md) | Zambia ZMW: Phase 7 Kwacha cash/bank accounts, current translation and USD/ZMW conversions |
| [phase-8-inventory-purchasing-intercompany.md](zambia-zmw/phase-8-inventory-purchasing-intercompany.md) | Zambia ZMW: Phase 8 native Kwacha purchasing, inventory valuation and intercompany postings |
| [verification-2026-10-23.md](zambia-zmw/verification-2026-10-23.md) | Zambia ZMW: independent verification of Phases 1–8, fixes applied, accounting evidence and release steps |

## UI unification — [`ui-unification/`](ui-unification/)

| Doc | What it covers |
|---|---|
| [2026-12-02-completion.md](ui-unification/2026-12-02-completion.md) | ERP and Factory UI unification — completion record of the eleven phases and their verification |
| [closeout.md](ui-unification/closeout.md) | UI Unification — phases 1–4 close-out: status of every audit finding, exports added and what is still open |
| [plan.md](ui-unification/plan.md) | UI Unification — standards, phased plan, owner decisions and progress tracker |
| [2026-12-02-completion.md](ui-unification/2026-12-02-completion.md) | UI Unification — completion record for all eleven phases (#3585) |
| [2026-12-02-erp-factory-ui-unification.md](superpowers/plans/2026-12-02-erp-factory-ui-unification.md) | UI Unification — follow-up implementation plan and audit coverage register |

## Plans and specs — [`superpowers/`](superpowers/)

Design plans and specs for in-flight work.

| Doc | What it covers |
|---|---|
| [plans/2026-10-03-retail-fashion-variants-wave1.md](superpowers/plans/2026-10-03-retail-fashion-variants-wave1.md) | Implementation and verification plan for the current Retail fashion-variant rollout |
| [plans/2026-10-05-retail-wave2-customers-pricing-tax-stock-count.md](superpowers/plans/2026-10-05-retail-wave2-customers-pricing-tax-stock-count.md) | Implementation and verification plan for the current Retail Wave 2 rollout |
| [plans/2026-10-29-offline-phase1.md](superpowers/plans/2026-10-29-offline-phase1.md) | Phase 1 outbox scope and acceptance |
| [plans/2026-10-29-offline-phase2.md](superpowers/plans/2026-10-29-offline-phase2.md) | Phase 2 prepared reads and identity requirements |
| [plans/2026-10-29-offline-phase3.md](superpowers/plans/2026-10-29-offline-phase3.md) | Phase 3 factory server safety and acceptance |
| [plans/2026-10-30-offline-integrated-roadmap.md](superpowers/plans/2026-10-30-offline-integrated-roadmap.md) | Remaining offline work planned for Phases 7–11 |
| [plans/2026-10-30-offline-phase5.md](superpowers/plans/2026-10-30-offline-phase5.md) | Phase 5 browser snapshot encryption and limitations |
| [plans/2026-12-02-erp-factory-ui-unification.md](superpowers/plans/2026-12-02-erp-factory-ui-unification.md) | ERP and Factory UI unification follow-up plan and audit finding register |
| [specs/2026-10-03-retail-fashion-variants-wave1-design.md](superpowers/specs/2026-10-03-retail-fashion-variants-wave1-design.md) | Current Retail color + size variant and variant-image contract |
| [specs/2026-10-05-retail-wave2-customers-pricing-tax-stock-count-design.md](superpowers/specs/2026-10-05-retail-wave2-customers-pricing-tax-stock-count-design.md) | Current Retail customers, discounts, tax foundation and physical stock-count contract |

## `archive/`

Records of finished work, grouped by programme. They explain *why* decisions were
made and are accurate as of the day they were written, but nothing there describes
current behaviour. New phase documents are written straight into `archive/`;
promoting one out means reclassifying it in `config/doc-index.json`, which is the
moment to check that it is still true.

Programme folders: [`accounting/`](archive/accounting/), [`erp-column-filter/`](archive/erp-column-filter/), [`christmas-mode/`](archive/christmas-mode/), [`company12-historical-reconciliation/`](archive/company12-historical-reconciliation/), [`cost-centers/`](archive/cost-centers/), [`database-hardening/`](archive/database-hardening/), [`engineering/`](archive/engineering/), [`erp-90/`](archive/erp-90/), [`erp-supplier-returns/`](archive/erp-supplier-returns/), [`factory-dispatch-trip-accounting/`](archive/factory-dispatch-trip-accounting/), [`factory-loading-dispatch/`](archive/factory-loading-dispatch/), [`factory-mix-cost-integrity/`](archive/factory-mix-cost-integrity/), [`golden-coast/`](archive/golden-coast/), [`historical-sales-cogs/`](archive/historical-sales-cogs/), [`intercompany-container-trading/`](archive/intercompany-container-trading/), [`known-issues/`](archive/known-issues/), [`linked-receipt-corrections/`](archive/linked-receipt-corrections/), [`mobile/`](archive/mobile/), [`multi-currency/`](archive/multi-currency/), [`observability/`](archive/observability/), [`offline/`](archive/offline/), [`performance/`](archive/performance/), [`permissions-control-center/`](archive/permissions-control-center/), [`pressing-machine-tracking/`](archive/pressing-machine-tracking/), [`production-target-bonuses/`](archive/production-target-bonuses/), [`properties/`](archive/properties/), [`releases/`](archive/releases/), [`remote-support/`](archive/remote-support/), [`retail-pos-inventory/`](archive/retail-pos-inventory/), [`retail-supplier-stock-import/`](archive/retail-supplier-stock-import/), [`root-reports/`](archive/root-reports/), [`security/`](archive/security/), [`shared-ui/`](archive/shared-ui/), [`stock-transfer-order-whatsapp-approval/`](archive/stock-transfer-order-whatsapp-approval/), [`ticket-management/`](archive/ticket-management/), [`translation/`](archive/translation/), [`ui-unification-audit-2026-11-13/`](archive/ui-unification-audit-2026-11-13/), [`unified-accounting/`](archive/unified-accounting/).
Older records sit directly in `archive/`.

[CI workflow simplification implementation plan](superpowers/plans/2026-11-24-ci-workflow-simplification.md) records the ten-phase scope and verification decisions.

### Properties purchasing cutover

- [Centralization design](accounting/properties-existing-po-centralization-plan.md)
- [Phase 2 evidence runbook](accounting/properties-cutover-phase2-runbook.md)
- [Phase 3 supplier centralization](accounting/properties-supplier-centralization-phase3.md)
- [Phase 4 historical OTW conversion](accounting/properties-historical-otw-phase4.md)
- [Phase 6 isolated-only transfer](accounting/properties-test-cutover-phase6.md)
- [Production qualification and signing runbook](accounting/properties-production-otw-release.md)

## Integration and desktop references

- [HMD Connector Phase 10: bounded POS drafts](hmd-connector-phase10-pos-drafts.md)
- [HMD Connector Phase 10 Retail stock-count read](hmd-connector-phase10-retail-stock-count.md)
- [HMD Connector Phase 11: canonical account-period XLSX](hmd-connector-phase11-financial-report.md)
- [HMD connector Phase 13 PostgreSQL matrix](hmd-connector-phase13-matrix.md)
- [AI connector on the live ERP (read-only)](hmd-connector-live.md)
- [HMD connector hosted read-only test service](hmd-connector-staging.md)
- [HMD Connector Phase 6: bounded linked purchase](hmd-connector-phase6-linked-purchase.md)
- [HMD connector Phase 6 — bounded ordinary purchase import](hmd-connector-phase6-purchase-import.md)
- [HMD Connector Phase 7: bounded linked receipt and permanent reversal](hmd-connector-phase7-linked-receipt.md)
- [Desktop responsive acceptance (phases 5–6)](ui/desktop-responsive-acceptance.md)
