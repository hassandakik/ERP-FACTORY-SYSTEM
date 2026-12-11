# System performance audit — Phase 1

Recorded December 4, 2026 on `feature/system-wide-performance-optimization`.

## Completion record

Phase 1 establishes the route inventory, production request and database baseline, authenticated browser measurements, and regression coverage. Application measurements bind to performance branch revision `b5cfdc17e21d63c5b4035820786e685aa19cb1f6`. Live production reported version `dcb6cd53`, corresponding to the full deployment SHA in the production evidence.

| Deliverable | Evidence |
|---|---|
| Frontend route inventory | 394 workspace/path registrations across 360 distinct patterns, including guarded routes and compatibility aliases. Every registration has a source location. Eleven priority workloads are identified. [Route inventory](routes.tsv) |
| Backend route inventory | The existing ordered manifest contains 2,550 registrations and 89 middleware mounts. [Repository route manifest](../../../../config/route-manifest.json) |
| Production request and infrastructure baseline | 600 responses across nine endpoints during 09:00–18:00 UTC, 183 slow-request warnings, ten hourly resource samples, and deployment timestamps. [Production report](production-baseline.md) |
| Production database baseline | Read-only PostgreSQL capture at 18:05:23 UTC, table estimates, query fingerprints, cumulative counters and reset information. [Aggregate evidence](production-baseline.json) and [repeatable SQL](production-baseline.sql) |
| Signed-in production browser | Date changes, populated scrolling, and warm navigation in Beirut Factory, with the deployed build checked through the app. [Live browser evidence](production-browser-baseline.json) |
| Repeatable signed-in local browser | Production bundle, real login and PostgreSQL fixture with 864 historical bales. Running build identity and hashes of 204 served JavaScript/CSS assets were verified. [Local browser evidence](browser-baseline.json) |
| Regression coverage | Validation results are recorded in [validation.json](validation.json). Three new real-PostgreSQL tests cover historical pagination, legacy data and action timestamps. |

## Observed performance

Historical Stock Entry History requests had a p95 server response time of 3,485 ms in the 44-request pre-fix sample and 183 ms in the 22-request sample after both original fixes. The detailed historical cohorts had p95 values of 3,545 ms and 208 ms. These are natural-traffic observations across different request inputs and deployments. [Production report](production-baseline.md)

In the signed-in production browser, the first measured December 3 selection rendered in 404 ms. Two later visits took 162 ms and 182 ms. Four completed down/up scrolls retained populated rows in all 55 geometry samples. Warm Daybook revisits took 205–1,010 ms, and Bale Explorer revisits took 452–1,047 ms. Browser-control round trips are included in these measurements. [Live browser evidence](production-browser-baseline.json)

The repeatable local run used two historical days, each containing 432 bales across 144 worker/product groups. The first 100 groups displayed 300 bales, and progressive loading reached all 432 unique references for the selected day. [Local browser evidence](browser-baseline.json)

| Local scenario | Result |
|---|---:|
| First two detailed backdate visits | 353.56 ms / 207.52 ms |
| Eight cached backdate revisits, p95 | 291.08 ms |
| Warm Stock Entry navigation, p95 | 149.91 ms |
| Warm Daybook navigation, p95 | 102.92 ms |
| Warm Accounts navigation, p95 | 99.93 ms |
| Warm Bale Explorer navigation, p95 | 133.77 ms |
| Pagination from 300 to 432 dated rows | 493.56 ms |
| Scroll frame interval p95 / maximum | 16.8 ms / 16.8 ms |
| Empty-content samples during scrolling | 0 of 122 |

Hard document navigation remained approximately 1.41 seconds for Stock Entry and 1.34 seconds for Daybook at p95. An earlier run during concurrent host validation had frame intervals up to 233.3 ms. The recorded rerun paused heavy checks. Local data volume, cloud-browser overhead, sampling size and visible-control readiness are described in each evidence file. The measurements cover representative priority routes. The inventory covers the registered route surface.

## Regression checks

The new PostgreSQL tests execute the normal authenticated HTTP endpoint using the repository's rolled-back factory fixture. They check 105 groups across the 100-group page boundary, exact global totals, full-result parity, offset and limit behavior, empty pages, unique membership, lite responses, nullable group keys, historical creation-date fallback, sold/deleted/removed bales, company isolation, global reference search, date-scoped search, and attributed action timestamps. Source rows and voucher state are checked after reads.

Existing tests cover request cancellation/reuse, lazy worker pickers, history paging, Bale Explorer summaries and requests, Accounts, Net Position, Payroll, Daybook, supplier indexing, customer balances, and the database telemetry collector. Final commands and outcomes are recorded with the source revision. [Validation](validation.json)

## Repeat the measurements

Generate or verify the route inventory from the repository root.

```sh
node scripts/audit-ui-performance-routes.mjs
node scripts/audit-ui-performance-routes.mjs --check
```

The production SQL queries run through the confirmed read-only database connection. Request-log extraction and percentile definitions are documented alongside the saved measurements. [Production reproduction method](production-baseline.md)

For local browser measurements, migrate a disposable loopback database using the repository migration runner. Set `NODE_ENV=test`, `DATABASE_URL`, `ERP_SMOKE_USERNAME` and `ERP_SMOKE_PASSWORD`, then run the fixture and build.

```sh
node scripts/prepare-system-performance-browser-fixture.mjs
npm run build
```

Start `dist/index.js` with that database, `NODE_ENV=test`, `ENABLE_SCHEDULERS=false`, a local `SESSION_SECRET`, the desired `PORT`, and `BUILD_VERSION` set to the full checked-out commit. Set `ERP_PERF_BASE_URL` to the local server, and use the same fixture username and password for the benchmark. `ERP_PERF_CHROME_PATH` can specify an installed Chromium binary.

```sh
node scripts/measure-system-performance-browser.mjs
```

The fixture validates the effective PostgreSQL connection host before inserting data. The benchmark checks the running build identity before and after measuring, verifies served assets against the local bundle, and writes raw measurements under `artifacts/system-performance-phase1`. Reproduction details and original hashes are retained in the local evidence.

## Recorded work for subsequent phases

The sampled production Factory Accounts and Daybook endpoints still exceeded the heavy API target below one second. Net Profit had a sampled 4,839 ms maximum, and existing bulk-payroll traffic produced a 584-query warning. These workloads retain priority for the later implementation and deployment comparisons. Normal API p95 below 500 ms, heavy API p95 below one second, cached navigation below 500 ms, smooth populated scrolling, and complete historical results remain the comparison targets.

The baseline establishes the measurements and regression checks needed to evaluate that work. Later release validation should capture the same workloads against the exact deployed revision.
