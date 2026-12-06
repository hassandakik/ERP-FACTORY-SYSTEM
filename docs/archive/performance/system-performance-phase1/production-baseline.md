# Production database and request baseline

Collected on December 4, 2026 for Phase 1 of the system-wide performance audit.

## Scope and source

The production observation window is December 4, 2026, 09:00–18:00 UTC. The database snapshot was taken at 18:05:23 UTC using the Render read-only PostgreSQL connector, which reported `transaction_read_only = on`. The service is HMD SYSTEM in the previously confirmed workspace. Provider resource identifiers, deployment bindings, measurements and query fingerprints are recorded in `production-baseline.json`. The accompanying SQL contains repeatable metadata and aggregate queries.

Production was running `dcb6cd53f448364e3df8e1045af9fabfba0cfc7c` from 15:46:26 UTC. Earlier traffic in the window spans the two initial backdate/scroll fixes. The separate performance branch was at `b5cfdc17e21d63c5b4035820786e685aa19cb1f6`. Its later optimizations require their own deployment measurements.

## Backdated Stock Entry History

All 265 captured GET responses were HTTP 200. Historical requests have an end date earlier than December 4 and apply the date filter. Searches that bypass the date filter are excluded from the historical cohort.

| Cohort | Historical requests | Median | p95 | Maximum |
|---|---:|---:|---:|---:|
| Before the backdate fix became live | 44 | 36 ms | 3,485 ms | 4,875 ms |
| Between the backdate and scrolling deployments | 2 | 29 ms | 31 ms | 31 ms |
| After both fixes became live | 22 | 33 ms | 183 ms | 208 ms |

For historical detailed responses, the pre-fix sample has 23 requests and p95 3,545 ms. The post-fix sample has 14 requests and p95 208 ms.

The first fix became live at 12:42:12 UTC on `19e956e17c458f370fd123a4328d80e6f4f0f7aa`. The scrolling fix became live at 12:50:21 UTC on `84d45ef1e8bd5b6e735530b5d07a787c2ee5c4eb`.

Natural traffic varies in date range, filters, company, cache state, payload size and deployment version. These observations establish the production baseline and the observed tail reduction. A controlled comparison needs the same request inputs and data at both revisions.

## Other observed endpoints

Latency is Render request-log `responseTimeMS`. Percentiles use nearest rank, `ceil(p × n)`. Responses with status 200 or 304 are included. The 304 counts are recorded explicitly.

| Endpoint | Method | Requests | 304 | Median | p95 | Maximum SQL count in warning sample |
|---|---|---:|---:|---:|---:|---:|
| /api/factory/accounts/list | GET | 78 | 0 | 1,462 ms | 2,762 ms | 23 |
| /api/factory/daybook | GET | 50 | 0 | 1,406 ms | 2,266 ms | 5 |
| /api/factory/customers | GET | 157 | 133 | 769 ms | 1,196 ms | 10 |
| /api/factory/net-position | GET | 3 | 0 | 1,513 ms | 1,591 ms | 103 |
| /api/stats/net-profit | GET | 7 | 0 | 329 ms | 4,839 ms | 35 |
| /api/factory/payrolls/mark-paid-bulk | POST | 3 | 0 | 1,124 ms | 6,243 ms | 584 |
| /api/accounts/all | GET | 16 | 0 | 262 ms | 4,691 ms | 27 |
| /api/factory/suppliers | GET | 21 | 14 | 28 ms | 121 ms | — |

The payroll measurements come from existing traffic. Query counts come from a separately captured sample of 183 slow-request warnings. Aggregated per-query database durations can exceed request wall time when queries overlap. For samples smaller than 20, nearest-rank p95 equals the largest observation.

These endpoints provide concrete priorities for later phase comparisons against the agreed normal API p95 target below 500 ms and heavy API target below one second.

## Database baseline

- PostgreSQL reports version 18.3 and approximately 2.66 GiB of database storage.
- Estimated live row counts include 52,167 Factory bales, 44,046 voucher entries, 14,941 vouchers and 125,646 canonical stock movements.
- The snapshot reports six database backends. Hourly Render samples range from four to seventeen active connections.
- The cumulative buffer hit ratio is approximately 99.993%. Database counters include 19,149 temporary files, about 35.6 GB of temporary bytes and 53 deadlocks over their retained history.
- `pg_stat_statements` reports a reset timestamp of March 31, 2026. Its cumulative query means, maxima and totals span different application versions and workloads. Query fingerprints enable the next audit to compare fresh counter deltas without retaining business data or SQL parameter values.
- Two post-fix grouped-history fingerprints began accumulating at 12:42:44 and 12:43:50 UTC. At capture, they had 37 and 56 calls, with mean execution times of 166.68 and 47.47 ms respectively. Their maxima were 487.95 and 474.99 ms.
- Ten hourly service metric samples show approximately 0.43–3.11% of one allocated CPU and 347–588 MiB of 2,048 MiB memory. These interval samples describe observed resource use. They may omit short spikes between sampling points.

Table row counts from `pg_stat_user_tables` are estimates. PostgreSQL counters and statement statistics are cumulative. The baseline records their reset information and avoids attributing retained historical events to this observation window.

## Reproduction

1. Use the confirmed workspace and the service/database identifiers in the JSON.
2. Run each statement from `production-baseline.sql` through a read-only transaction.
3. Retrieve request logs for each listed exact endpoint within the chosen UTC window. Split time windows recursively when the provider reports `hasMore`, then deduplicate identical log timestamps and enforce the outer time window.
4. Keep only the endpoint path, method, status, response timing and date-filter classification needed for aggregation. Discard query values, IP addresses, cookies, user identities and request identifiers.
5. Compute nearest-rank percentiles over all 200 and 304 responses. Keep history deployment cohorts and date-filtered workloads separate.
6. Retrieve slow-request warnings to attribute SQL counts and database durations. Record the warning sample size alongside the result.
7. Query service/database CPU, memory and active connections with an explicit resolution and capture the live deployment SHA.

Render's pathname-filtered HTTP metrics returned empty series, so this baseline uses request logs for HTTP timing. Timestamp-cursor pagination produced inconsistent counts across page sizes, and recursive time windows resolved the capture. The provider also returned one record from 08:59:59.678 UTC, which was excluded by the explicit outer-window filter. The final history sample contains all 265 in-window records across completed windows.

Browser navigation, render, date-change and scroll timings belong to the separate interactive baseline. This production capture completes the database and server-request portion of Phase 1.
