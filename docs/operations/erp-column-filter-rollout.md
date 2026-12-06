# Excel-style header filters: rollout register

Status: incomplete; do not merge this branch to main yet. The entries below are verified starting points, not a complete route inventory.

| Surface | Data boundary | Branch coverage and verification | Production |
| --- | --- | --- | --- |
| ERP → Stock → Stock Items (`/stock?tab=items`) | Paginated `/api/stock-items`; server-scoped facets, list and export | Existing Name, Group, Grade, Category, Aliases and Status. Shared contract preserves existing query format. | Already live via #3667, prior to this branch. |
| ERP → Inventory → By Location → View All Stock (`/inventory`) | `useLocationInventoryQueries` collects every authorized inventory API page before exposing the combined result. | Item Name and Category only, full row filtering and sorting. Table, card view and export share the final rows; filtered footer uses those rows. Component wiring and export inputs tested with fixtures, not in a deployed browser. Dynamic location, quantity, value and cost headers remain to be assessed. | Not deployed. |
| ERP Tracking → Containers OTW (`/tracking`) | `usePaginatedGITContainers` consumes a company-scoped cursor chain from `/api/git/containers`. | Not migrated. Integrate criteria before the snapshot/cursor, share with existing toolbar state and export, and retain scope and read-only SP behavior. Do not filter the currently downloaded prefix. | Not deployed. |

Additional surfaces to inventory include per-location inventory/group/stock movement reports, containers and imports, ERP Daybook/vouchers/account ledgers, Factory location inventory/Bale Explorer/tracking/production/dispatch, POS and Retail, Properties, and settings lists. Expand this register with one row per distinct data surface (including tabs that use different datasets), recording role, mobile, supported columns, pagination, export and grouped totals. Exclude entry forms, selection/action controls and summary tiles; document reasons for any excluded data columns.

## Release gate

- Do not expose fields denied to the user's role or rows outside its company/access scope, including in the picker or exports.
- Apply filters before any pagination or row windowing. Filtering browser-loaded data is only appropriate after the entire authorized result has arrived.
- Verify blank selection, multiple selected values, clear, sorting, and same row IDs/order in export. Numeric/date columns need their actual values and suitable filter controls. Do not compare formatted currencies as text.
- On ledger-like pages, retain original opening/closing and running balances. If subset totals are shown, label them as filtered; filtering cannot revalue inventory or mutate transactions.
- Confirm no partial deployment. Once coverage and regressions pass, use the normal release path. On the deployed commit, check each registered route with a permitted account and verify restricted roles do not gain access.
