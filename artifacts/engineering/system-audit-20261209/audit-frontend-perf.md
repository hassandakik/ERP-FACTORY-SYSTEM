# Frontend speed / client performance audit — ERP-FACTORY-SYSTEM

**Score: 54 / 100** (rubric in section d).

Scope: `client/src` (3,963 non-test TS/TSX files, 581k LOC), `shared/` as shipped to the browser, `vite.config.ts`, `build/*`, `client/public`, perf scripts, tsconfig.

Method: read-only. The static-import graph was computed with the TypeScript AST (type-only imports excluded) and cross-checked against the chunk graph of the existing production build in `dist/public`. Counts are by AST or grep. Scripts and raw output are in `/tmp/claude-0/s/748928416110/scratchpad/feperf/` (`graph.mjs`, `shells.mjs`, `heavy.mjs`, `dist.mjs`, `css.mjs`, `qast.mjs`, `keys.mjs`, `nplus1.mjs`, `search.mjs`, `classify.mts`).

Labels used below:
- **[measured build]** — supplied by the coordinator from a real production build, or read by me from `dist/public`. I did not run the build, typecheck, lint or tests.
- **estimate** — every ms / KB / request figure that is not measured.
- **unverified** — not confirmed in code or in a browser.

Nothing here was measured in a running browser; request counts are derived from code.

Stack correction: `package.json` declares React 19.2, Vite 8 (Rolldown), Tailwind 4, zod 4, TanStack Query 5, TypeScript 6.0.2 (plus `@typescript/native` = TS 7.0.2) — not React 18.

---

## (a) Metrics

### Startup and bundle

| Metric | Value | Source |
|---|---|---|
| Build time | 12 s | measured build |
| Emitted assets | 594 files, 22.9 MB raw / 6.0 MB gzip | measured build |
| First-page eager set (entry + modulepreloads + CSS) | 45 files, 2.17 MB raw / ~501 KB gzip | measured build |
| – index CSS | 758 KB raw / 87 KB gz (coordinator: 741 / 85) | `dist.mjs`, measured build |
| – form-vendor (zod incl. locale catalogs + react-hook-form) | 436 KB / 104 KB gz | measured build |
| – ui-vendor (all Radix + every lucide icon used anywhere) | 301 KB / 87 KB gz | measured build |
| – react-vendor | 211 KB / 63 KB gz | measured build |
| – index (app entry) | 158 KB / 47 KB gz | measured build |
| – db (Dexie) | 97 KB / 32 KB gz | measured build |
| Entry JS static closure | 43 chunks, 1,434 KB raw / 426 KB gz | `dist.mjs` |
| Entry source graph | 182 modules, 21,582 LOC, 811 KB source, 17 npm packages | `graph.mjs` |
| Lazy boundaries | 298 distinct dynamic-import targets; 284 `lazy(`/`lazyRetry(` call sites, 187 in `lazyPages.ts` | `heavy.mjs`, grep |
| Pages accidentally eager in a shell | 10 `pages/intercompany/*` modules (71 KB source) in the ERP and POS shells | `shells.mjs` |
| JS chunks with `exceljs-vendor` (930 KB) in their static closure | 42 of 563 (39 of 298 lazy roots at source level) | `dist.mjs`, `heavy.mjs` |
| JS chunks with the Drizzle `schema` chunk (454 KB) in their static closure | 28 of 563, including 3 of 4 shells | `dist.mjs` |
| i18n | 84 files, 3.5 MB source; English core eager = 40 KB source; Arabic + French = one 2.29 MB chunk | `ls`, `du` |
| CSS emitted | 27 files, 1,090 KB; 70% of it in the one blocking index file | `css.mjs` |
| Seasonal (Christmas) code in the entry graph | 18 files, 95 KB source (42.6 KB CSS + 52.8 KB TS) | `eager-files.txt` |
| `client/public` files > 200 KB | `labels/hmd-red.jpg` 2.22 MB; `dakzo-icon-512-v2.png` 263 KB (precached by the service worker) | `find -size` |
| Global `window.fetch` monkey-patches | 14 module-level (10 installed at boot) + 4 page-scoped | grep |

Static JS + CSS needed to render a route on a cold cache (entry + shell + page chunk closure, **[measured build]** via `dist.mjs`):

| Route chunk | Chunks | Raw | Gzip | Largest additions beyond the entry |
|---|---|---|---|---|
| Login | 45 | 1,459 KB | 433 KB | Login 24 KB |
| Properties shell | 59 | 1,664 KB | 491 KB | shellUser 131 KB |
| ERP shell | 84 | 2,331 KB | 632 KB | **schema 454 KB**, shellUser 131 KB, AppRoutes 62 KB |
| Factory shell | 76 | 2,273 KB | 613 KB | schema 454 KB |
| POS shell | 84 | 2,288 KB | 623 KB | schema 454 KB |
| Dashboard page | 64 | 1,689 KB | 501 KB | Dashboard 52 KB |
| POS sale page | 80 | 1,841 KB | 552 KB | POS 134 KB |
| Daybook page | 117 | 2,500 KB | 692 KB | schema 454 KB, Daybook 86 KB |
| Daily Production Report | 87 | 2,279 KB | 674 KB | recharts 313 KB, page 203 KB |
| Accounts page | 109 | 2,467 KB | 676 KB | schema 454 KB, Accounts 179 KB |
| Vouchers page | 103 | 3,200 KB | 924 KB | **exceljs 928 KB**, Vouchers 344 KB |
| Stock Items page | 95 | 3,302 KB | 897 KB | exceljs 928 KB, schema 454 KB |
| Settings page | 103 | 3,807 KB | 1,021 KB | exceljs 928 KB, Settings 584 KB, schema 454 KB |

(JS only; add the 87 KB gz stylesheet. Page rows exclude the shell's own chunks where they are not shared.)

Largest lazy chunks **[measured build]**: fortune-sheet-vendor 2.71 MB (582 KB gz); ApplicationInterfaceTranslator 2.29 MB (630 KB gz); exceljs-vendor 930 KB; xlsx-vendor 863 KB; Settings 589 KB; schema 454 KB; `esm` 454 KB (this is `@zxing/library`, the barcode decoder — dynamic-only, loaded by `pages/factory/pressing-scanner/cameraDecoder.ts`); html2canvas 408 KB; jspdf 400 KB; Vouchers 346 KB; recharts `CategoricalChart` 313 KB.

### Requests

| Metric | Value |
|---|---|
| HTTP requests before the first page's own queries, non-POS ERP user | ~21 + 1 WebSocket + 1 SSE stream (list in FE-07; from code) |
| Blocking steps before a page renders | 6 sequential: entry JS → `/api/auth/me` → `/api/user/companies` → shell chunk → `/api/my-erp-pages` → page chunk |
| Idle background requests, visible ERP tab | ~12.7 / min (FE-08; estimate from intervals in code) |
| Idle background requests, hidden tab | 5 / min (the tab heartbeat is not visibility-gated) |
| Distinct endpoints in a page's own `useQuery` calls (upper bound, includes dialogs) | Dashboard 9; POS sale 10; Daybook 7; Stock Items 12; Daily Production Report 14 |

### Data fetching

| Metric | Value |
|---|---|
| `useQuery` calls (object-literal form) | 1,266 (716 inline `queryFn`, 550 on the default URL fetcher) |
| `useMutation` calls | 868 |
| `useInfiniteQuery` / `useQueries` | 12 / 4 |
| `select:` used | 11 of 1,266 (0.9%) |
| `staleTime: 0` in `useQuery` | 56 |
| Polling `useQuery` sites (`refetchInterval` not `false`) | 61 (fastest 1 s, then 2.5 s, 4 s, eight at 5 s) |
| `invalidateQueries(` calls | 1,551; 9 with no arguments; 85 predicate-based |
| Functions containing ≥ 8 `invalidateQueries` calls | 54 (max 31) |
| Endpoints queried under both a plain key and a company-scoped key | 31 |
| `useQuery` calls whose key/queryFn mention `limit/page/cursor/offset` | 29 of 1,266 (2.3%); 38 of 578 query-using files set such params |
| Raw `fetch(` sites / `apiRequest(` sites | 672 / 718 |
| Client write call sites the realtime classifier maps to no topic (→ blanket invalidation) | 204 of 465 (44%) |
| JSX sites rendering a query-owning component inside `.map()` | 14 (heuristic; none confirmed as an N+1) |

### Rendering

| Metric | Value |
|---|---|
| Virtualization library | none; one in-house hook `hooks/useBoundedTableRows.ts`, used by 3 surfaces |
| Files rendering table rows via `.map(` | 505; 99 (20%) contain any paging/slice/window marker |
| `memo(` | 11 |
| `useMemo` / `useCallback` / `useEffect` / `useState` | 749 / 276 / 687 / 4,063 |
| Most `useState` in one file | 77 (`pages/payroll/usePayrollState.ts`); 30 files have ≥ 20 |
| Most effects in one file | 6 (5 files have ≥ 5) |
| `key={index}`-style keys | 332 (+38 template keys built from an index) |
| `watch()` with no arguments / `.watch(` / `useWatch` | 2 / 70 / 1 |
| `<X.Provider value={{…}}>` object literals | 12 (7 are app-wide contexts) |
| Consumers of those contexts | `useCompany` 329 files, `useCurrencyContext` 99, `useApplicationLanguage` 80, `useAppMode` 77, `useDateFormat` 74 |
| Web Workers | 0 |
| `startTransition` / `useTransition` | 0; `useDeferredValue` 6 |
| `setInterval` sites | 27; 2 are permanent 1 s module-level intervals |
| `addEventListener` / `removeEventListener` | 205 / 179 |
| Client performance telemetry (web-vitals, `PerformanceObserver`, long tasks) | none |

### Tooling

| Metric | Value |
|---|---|
| Typecheck | 44 s on 4 cores **[measured]**; one program over 8,350 non-test files / 1.22M LOC, 4 GB heap |
| Lint | 77 s, needs a 6 GB heap **[measured]** |
| tsconfig | single project, no references; `incremental` on, build-info stored inside `node_modules/typescript/` |

---

## (b) Findings

Severity = user-visible cost × how many users hit it.

### FE-01 — The Drizzle database schema ships to every ERP, Factory and POS session — **high**
**Evidence.** `shared/erpRouteAccess.ts:6` does `import { ROUTE_TO_FEATURE, type FeatureKey } from "./schema"`; `shared/schema.ts` is `export * from "./schema/index"`. Chain: `app/ErpShell.tsx → components/AppSidebar.tsx → shared/erpNavigationPolicy.ts → shared/erpRouteAccess.ts → shared/schema.ts`. At source level the three shells' static closures contain 120 `shared/schema/**` modules (~792 KB source) plus `drizzle-orm` and `drizzle-zod`. In the built output the `schema-*.js` chunk is 454 KB, contains 3,596 `.notNull()` column definitions, and is statically imported by `erpRouteAccess` (hence all three shells) and by 7 page chunks (Accounts, AccountingCreate, Customers, EditSupplier, Payroll, Settings, StockItems); 28 of 563 chunks have it in their static closure. 148 client files import `@shared/schema`, 21 as value imports. `pgTable(...)` calls are top-level side effects in first-party modules, so they cannot be tree-shaken. The Properties shell does not have it (1,664 KB vs 2,331 KB).
**User impact.** 454 KB of JS (estimate ~110–130 KB gzip) downloaded, parsed and executed before the sidebar can render, to obtain one constant map. Estimate 80–200 ms main-thread time on a mid-range phone.
**Fix.** Move `ROUTE_TO_FEATURE`/`FeatureKey` and the other client-used values (enums, the zod insert schemas forms really use) into dependency-free modules; ban value imports of `@shared/schema` from `client/src` with `no-restricted-imports`; add `/shared/schema/` and `/node_modules/drizzle-orm/` to `HEAVY_STARTUP_MODULE_MARKERS` in `build/viteInitialChunkAuditPlugin.ts`.
**Effort.** M. **Expected gain.** −454 KB raw from three shells and from 28 chunk closures.

### FE-02 — ExcelJS (930 KB) is a static dependency of 42 chunks, including Vouchers, Stock Items and Settings — **high**
**Evidence.** `client/src/lib/excelHelper.ts:2-3`: `import ExcelJS from "exceljs"; import Papa from "papaparse"`. 50 files import `@/lib/excelHelper`; 48 are top-level value imports, 19 use `import("@/lib/excelHelper")`. Chains: `pages/Vouchers.tsx → VouchersWorkspace → vouchers/StockAdjustmentForm → useStockAdjustmentFormModel.ts → excelHelper`; `pages/StockItems.tsx → stockitems/StockItemsDialogs → components/CombinedImportDialog → StockNameUpdateImport.tsx → excelHelper`; `pages/Settings.tsx → settings/DataToolsTab → … → useDataToolsCostPriceImport.ts → excelHelper`. Built graph: `exceljs-vendor` is statically imported by the `excelHelper` and `engine` chunks and sits in the static closure of 42 chunks. `build/viteLazyHeavyImportsPlugin.ts` rewrites the import at build time for exactly two files.
**User impact.** Opening Vouchers costs 3.2 MB raw / 924 KB gz of static JS, of which 928 KB is ExcelJS that most visits never use; Settings is 3.8 MB / 1.02 MB gz.
**Fix.** Make `excelHelper.ts` a thin facade whose functions `await import("exceljs")` internally; keep the pure `utils` in `excelHelperPlainCellValue.ts` free of the ExcelJS import; delete the rewrite plugin. Do the same for the two static `xlsx-js-style` importers (`pages/factory/useFactoryCustomerStatementState.ts`, `factorycustomerstatement/statementHelpers.ts`; the 863 KB `xlsx-vendor` is a static import of the FactoryCustomerStatement chunk) and the four static `papaparse` importers under `factoryimport/`.
**Effort.** M. **Expected gain.** −930 KB raw (estimate −250 KB gz) on 39 routes; −863 KB on the customer-statement route.

### FE-03 — The 2.29 MB translation chunk also loads for English phone users, and Arabic/French rendering is done by rewriting the DOM — **high**
**Evidence (when it loads).**
- Non-English: `contexts/ApplicationLanguageContext.tsx:36-39` lazy-loads `@/components/ApplicationInterfaceTranslator` and renders it only when `language !== "en" && translationReady`.
- English too: `components/ErpMobileNavSheet.tsx:5` and `components/PropertiesMobileNavSheet.tsx:4` do `import { translateApprovedInterfaceText } from "@/components/ApplicationInterfaceTranslator"` to search page names. In the built graph both nav-sheet chunks statically import `ApplicationInterfaceTranslator-*.js`. So the first tap on "More" in the phone bottom nav downloads 2.29 MB / 630 KB gz in any language. Desktop English users never load it.
**Evidence (runtime cost).** `ApplicationInterfaceTranslator.tsx:15-21` observes `#root` with `childList + subtree + characterData + attributes`, plus one observer per Radix portal (`:84-107`); `:66-76` walks each changed subtree with a `TreeWalker`. Each text node goes through `translateApprovedInterfaceText` (`…Helpers.ts:174-181`), which tries 27 catalog functions in order (`:144-172`) after ~25 `isApproved…` predicates. `schedule()` (`:128-135`) compares each new node with every pending node via `contains()`, quadratic in a burst. Arabic and French catalogs are in the same chunk.
**User impact.** Phone users: a 630 KB gz download behind a navigation tap (estimate 2–6 s on a slow mobile link before the menu opens). Arabic/French users: the same download on every cold start, then a DOM re-walk after every React commit; a 500-row × 10-column table is ~5,000 text nodes × up to ~50 calls in the miss case (numbers, codes), estimate 30–150 ms per large commit (unverified by profiling), plus an English-then-translated flash.
**Fix.** (1) Give the nav sheets a small page-name map instead of the full translator — S. (2) Merge the 27 catalogs into one `Map` at load and early-return for strings with no letters; replace the pairwise `contains()` scan; split the chunk per language — S/M. (3) Long term move strings to render-time `t()` (already used in 80 files) — XL.
**Effort.** S for (1). **Expected gain.** (1) removes 630 KB gz from the English mobile path; (2) roughly halves the chunk per user and most per-commit cost.

### FE-04 — 758 KB blocking stylesheet; 27% of it is duplicated colour fallbacks — **high**
**Evidence.** `index-*.css` is 758 KB raw / 87 KB gz, the largest file in the eager set (`css.mjs`). Composition: 5,083 distinct class names; 1,353 `@supports (color:color-mix(in lab,red,red))` blocks totalling 203 KB (27%) — Tailwind 4 emits each opacity-modified colour twice (sRGB fallback plus a `color-mix` version); 206 KB in `:is(.dark …)` rules; 188 KB of custom-property declarations; ~22 KB of Christmas rules; ~46 KB of rules mentioning `factory`. Tailwind source leakage is **not** the cause: only 39 class names exist solely outside `client/` (4,410 match tokens in `client/`), even though `index.css` has no `@source` and Tailwind scans from the repo root. Vite is splitting page CSS correctly (26 other CSS files, 332 KB). `build/viteCssColorMixPlugin.ts` exists to remove `color-mix()` "so the live stylesheet never contains the function", but 2,959 `color-mix(` expressions still ship because the plugin runs before Tailwind generates utilities.
**User impact.** Render-blocking: 87 KB gz to fetch and 758 KB to parse before first paint (estimate 40–120 ms on a mid-range phone), and a larger rule set for every style recalculation. The remote-support capture path that the plugin was meant to speed up presumably still meets `color-mix` (unverified).
**Fix.** Add a post-Tailwind PostCSS pass that keeps one form per colour (the plain fallback also satisfies the html2canvas goal); move seasonal and shell-specific CSS behind their lazy components; add a CSS budget to `viteBundleBudgetPlugin` (CSS is currently unbudgeted).
**Effort.** S–M. **Expected gain.** Estimate −200 to −270 KB raw (gzip gain smaller, ~10–20 KB) and the capture path gets what the plugin intended.

### FE-05 — `manualChunks` makes the login page pay for the whole app's icons, Radix, forms and zod locales — **medium**
**Evidence.** `vite.config.ts:117-146` forces every `@radix-ui/*`, `@floating-ui/*`, `lucide-react`, cva, clsx, tailwind-merge into `ui-vendor` and `react-hook-form` + `@hookform/*` + `zod` into `form-vendor`. The entry needs six Radix packages and uses zod only in `lib/zodJitless.ts` and `contracts/sessionContracts.ts`; it never imports react-hook-form (first reached at `components/DailyRateModal.tsx → ui/form.tsx` in the shell). Because a manual chunk is all-or-nothing, the entry loads all 307 distinct lucide icons used across 1,453 files. `form-vendor` (436 KB) contains zod's locale message catalogs (German, Japanese, Korean strings are present), `toJSONSchema`, and react-hook-form. `date-fns` is forced into `routing-vendor` with wouter.
**User impact.** `ui-vendor` + `form-vendor` = 191 KB of the ~501 KB gz first-page set; Login needs 1,459 KB raw / 433 KB gz of JS for a 24 KB page.
**Fix.** Drop the `ui-vendor` and `form-vendor` rules (keep `react-vendor`, `query-vendor`) and let the bundler split by use; import zod so that locales are not pulled in (`zod/mini`, or a hand-written guard for the two entry-path contracts); then re-tune `STATIC_GRAPH_BUDGETS_KB`.
**Effort.** S–M. **Expected gain.** Estimate −100 to −150 KB gz on first load.

### FE-06 — 44% of write endpoints trigger a blanket refetch in every open tab of the company — **high**
**Evidence.** `shared/realtimeInvalidation.ts:141-232` maps a write URL to topics; unknown paths return none, "which keeps the legacy blanket invalidation fallback". On the client a topic-less message sets `pendingInvalidation.blanket = true` (`hooks/queryMatchesPendingInvalidation.ts:204-207`) and every active query except five stable prefixes matches (`:5-11`, `:176`). Running the real classifier over the 465 statically resolvable client write URLs (`classify.mts`): 261 topical, **204 blanket**. Unclassified families: `/api/user-preferences` (the classifier lists `/api/user/preferences`, not the URL `hooks/use-user-preferences.ts:26` writes), `/api/auth/passkey`, `/api/auth/confirm-password`, `/api/export/start`, `/api/whatsapp/*`, `/api/purchase-orders/*`, `/api/retail/*`, `/api/payroll/runs`, `/api/intercompany-*`, `/api/accounting/*`, `/api/files/*`, `/api/tickets/*`, `/api/admin/account-migration`. Broadcast is per company (`server/routes/writeInvalidationSignal.ts:15-17`, `server/wsServer.ts:211`).
**User impact.** One user saving a preference or starting an export makes every visible tab in the company refetch all mounted queries: N tabs × 10–25 requests (estimate), each a full body because ETags are off (`server/index.ts:118`) and API reads are forced `no-store`.
**Fix.** Classify the missing families (an explicit "none" for auth/preferences/export; real topics for retail, purchase orders, payroll runs, intercompany, properties); fix the `/api/user-preferences` path in both the classifier and `TOPIC_QUERY_PREFIXES.reference`; add a test that fails when a registered write route has no classification.
**Effort.** M. **Expected gain.** Removes the largest source of refetch storms.

### FE-07 — About 21 requests and a 6-step waterfall before the first page asks for its own data — **high**
**Evidence (requests an ERP, non-POS user makes before page queries; from code).**
1. `GET /api/auth/me` — gate (`App.tsx:117-131`, `contracts/sessionQueryContracts.ts:59-80`).
2. `GET /api/language-preference` (`contexts/ApplicationLanguageContext.tsx:83`).
3. `GET /api/user/companies` — gate (`contexts/useCompanySelectionState.ts:144`; `AppHelpers.tsx:128`).
4. `GET /api/user-preferences` (one shared key in `DateFormatContext.tsx:42`, `useCurrencyProviderState.ts:30`, `hooks/use-user-preferences.ts:19`).
5. `GET /api/companies/:id` (`useCurrencyProviderState.ts:49`, `useDailyRateModalState.ts:42`).
6. `GET /api/exchange-rates/latest` (`useCurrencyProviderState.ts:109`).
7. `GET /api/exchange-rates/check-today` (`useDailyRateModalState.ts:47`).
8. `GET /api/company-settings` (`useAuthenticatedAppData.ts:64`, `AppSidebar.tsx:72`).
9. `GET /api/my-erp-pages` — gate (`app/ErpAccessBoundary.tsx:73`).
10. `GET /api/chat/unread-count` (`AppSidebar.tsx:115`).
11. `GET /api/seasonal/christmas-mode` (`hooks/useChristmasMode.ts:30`).
12. `GET /api/build-info` (`App.tsx:77`).
13–20. Eight whole-collection prefetches fired on company adoption for every non-POS role, whatever page is open: `/api/suppliers`, `/api/customers`, `/api/locations`, `/api/employees`, `/api/fixed-assets`, `/api/stock-groups`, `/api/stock-categories`, `/api/stock-grades` (`contexts/useCompanySelectionState.ts:25-48`, called at `:163`).
21. After idle: `POST /api/screen-feed/control/tab-heartbeat` (preceded by `GET /api/csrf-token`), `PATCH /api/user-presence`, an `EventSource` on `/api/screen-feed/control/status`, and the WebSocket.
Factory companies add `/api/factory/my-access`, `/api/my-permissions`, `/api/factory/settings`.
**The prefetch is partly wasted.** It uses the key `[url, companyId]` (`lib/frontendDataArchitecture.ts:43-49`). Consumers do not agree on that shape: `/api/locations` has 23 `useQuery` sites keyed `["/api/locations"]` vs 14 scoped; `/api/stock-groups` 7 bare vs 4 scoped; `/api/stock-categories` 2 bare, 0 scoped; `/api/stock-grades` 2 bare, 0 scoped. The Stock Items page (`pages/stockitems/useStockItemsQueries.ts:47-50`) uses the bare keys, so it downloads all four again; the categories and grades prefetches are never read by any exact-key consumer.
**Waterfall.** entry JS → `/api/auth/me` → `/api/user/companies` → lazy shell chunk (`app/AuthenticatedApp.tsx:20-23`) → `/api/my-erp-pages` → lazy page chunk → page queries. Each step starts only after the previous resolves.
**User impact.** On a 150 ms-RTT link the serial part alone is ~6 round trips ≈ 0.9 s before page data is requested (estimate), and the eight prefetches compete with the page's own requests for the connection.
**Fix.** One `/api/bootstrap` response (user, companies, active company, settings, preferences, ERP page access, language, seasonal flag); start the shell chunk import in parallel with `auth/me` using the last company type from `localStorage`; restrict the prefetch to endpoints with a consumer on the current route and align key shapes (FE-12).
**Effort.** M. **Expected gain.** Estimate −10 to −15 requests and −3 round trips per cold load.

### FE-08 — An idle tab makes ~12.7 requests a minute; a hidden tab still makes 5 — **medium**
**Evidence.**

| Source | Interval | Per min | Visibility-gated | Location |
|---|---|---|---|---|
| `POST /api/screen-feed/control/tab-heartbeat` | 12 s | 5 | **no** | `hooks/use-remote-control-session.ts:30,101,120`; mounted for every user via `RemoteSupportRuntime → RemoteSupportIndicator.tsx:25` |
| `GET /api/build-info` | 15 s | 4 | yes | `buildInfoWatch.ts:56-58` |
| `GET /api/seasonal/christmas-mode` | 30 s | 2 | yes | `hooks/useChristmasMode.ts:36-39` (also `refetchOnMount: "always"`, `refetchOnWindowFocus: true`), all year |
| `GET /api/chat/unread-count` | 60 s | 1 | yes | `AppSidebar.tsx:115`, `lib/queryPolicies.ts:171-181` |
| `PATCH /api/user-presence` | 90 s | 0.67 | yes | `hooks/use-presence.ts:5,60` |

Each tab also holds a WebSocket and a separate `EventSource` (`use-remote-control-session.ts:139`). `hooks/useCan.ts:146` adds a 30 s poll of `/api/my-permissions` on pages that check a feature key. Two permanent 1 s timers do no network but wake the tab every second: `lib/v5AllocationPaginationClient.ts:278` (installed from `main.tsx:5`) and `lib/daybookPaginationClient.ts:268`. Page-level polling: 61 queries, fastest `useFactoryPriorityScanSession.ts:66` at 1 s. `/api/health` is not polled, because `OFFLINE_MODE_ENABLED = false` selects the stub connectivity provider.
**User impact.** 100 visible tabs ≈ 1,270 requests/min of overhead; phones keep the radio awake.
**Fix.** Deliver build version, force-refresh token, seasonal flag and remote-control session state over the existing WebSocket; keep one slow fallback poll; gate the heartbeat on visibility; replace the 1 s route polls with the `pushState`/`popstate` hooks those modules already install.
**Effort.** M. **Expected gain.** ~12.7 → ~1–2 requests/min per idle tab; one long-lived connection instead of two.

### FE-09 — Seasonal and switched-off features are on the startup path — **medium**
**Evidence.** `app/AuthenticatedAppOverlays.tsx:3-10` statically imports five Christmas components and six stylesheets (18 files, 95 KB source; `christmasLoginEntrance-*.js` is in the `index.html` modulepreload list). `lib/featureFlags.ts:12` sets `OFFLINE_MODE_ENABLED = false`, yet Dexie is in the entry (`App.tsx → app/useAuthenticatedUser.ts → lib/offline/offlineReadCache.ts → lib/db.ts`; `db-*.js` 97 KB / 32 KB gz and `offlineReadCache-*.js` are modulepreloaded) and every shell statically imports `components/OfflineBanner.tsx → lib/offlineQueue.ts, lib/offline/*` although `OfflineBanner.tsx:50` returns `null` when the flag is off.
**User impact.** Estimate 45–60 KB gz and its parse time on every cold start.
**Fix.** `lazy()` the seasonal overlay behind the flag; import offline modules dynamically behind the compile-time constant so the dead branch tree-shakes. **Unverified:** whether the offline read cache / cold-start ticket is in production use independently of the flag — check before moving Dexie.
**Effort.** S. **Expected gain.** ~32 KB gz (Dexie) + ~15–25 KB gz.

### FE-10 — Ten stacked `window.fetch` wrappers; compact payloads are parsed three times — **medium**
**Evidence.** Module-level `window.fetch = …` in 14 `client/src/lib` files; ten are in the boot graph: `requestStormGuard.ts:244`, `forcedApiRefresh.ts:80`, `accountingRequestFetchGuard.ts:81`, `v5AllocationPaginationClient.ts:177`, `operationalBandwidthFetch.ts:154`, `bandwidthFetch.ts:202`, `bandwidthHotspotGuard.ts:199`, `bandwidthPayloadGuard.ts:100`, `clientObservability.ts:119`, `queryClient.ts:239`. Four more install with their pages; four pages patch `fetch` temporarily (`Analytics.tsx:53`, `BaleProductsBilingual.tsx:83`, `FactoryWorkerDetail.tsx:44`, `factory/customerLoadingAvailability.ts:49`). `operationalBandwidthFetch.ts:124-146` does `response.clone().json()`, rebuilds the objects, returns `new Response(JSON.stringify(decoded))`, and the caller then calls `res.json()` again; `v5AllocationPaginationClient.ts:211` + `…Helpers.ts:44` and `bandwidthFetch.ts:59,102,180` do the same. The stock-allocation response is ~543 KB by the code's own comment. `v5AllocationPaginationClient.ts:259-266` drives pagination from a document-level click listener matching a `data-testid`. Vite warns that the dynamic import of `lib/daybookPaginationClient.ts` is ineffective: it is imported statically at `pages/factory/daybook/factoryDaybookExportActions.ts:2` and dynamically at `useFactoryDaybookFilterState.ts:169`.
**User impact.** Per request: ten URL parses and async hops (estimate 1–3 ms total). Per large response: parse → stringify → parse on 500 KB is an estimated 15–40 ms of blocked main thread on the heaviest screens. Request behaviour depends on wrapper install order and cannot be read from the calling component.
**Fix.** One `apiFetch` pipeline with ordered, named middleware; decoders hand parsed objects to the query function; page pagination moves into `useInfiniteQuery`.
**Effort.** L. **Expected gain.** No double/triple JSON work on large lists; fetch behaviour becomes testable.

### FE-11 — Most list endpoints are fetched whole and filtered in the browser — **medium**
**Evidence.** 29 of 1,266 `useQuery` calls mention `limit/page/cursor/offset`; 38 of 578 query-using files set such parameters. Bare whole-collection queries: `/api/factory/suppliers` 11 sites, `/api/factory/customers` 10, `/api/factory/bale-products` 10, `/api/suppliers` 6, `/api/ledger-accounts` 5, `/api/employees` 4, `/api/factory/mix-batches` 4, `/api/factory/raw-stock` 4, `/api/accounts/all` 3, `/api/customers` 3, `/api/stock-items` 3, `/api/factory/containers` 3, `/api/factory/bales` 2. Examples: `pages/factory/ProductionSummary.tsx:34` loads every bale without `lite=1` to summarise client-side; `pages/dashboard/useDashboardData.ts:114,126` loads both `/api/accounts/all` and `/api/accounts/all-ledger`; `pages/useErpPOImportData.ts:138` and `components/StockNameUpdateImport.tsx:55` load full `/api/stock-items`, recorded as 649 KB in `.agents/memory/stock-items-bandwidth-fix.md`. Already fixed and properly paged: Stock Items list, Bales History (`limit=100`), Daybook, account statement.
**User impact.** Payload and parse time grow linearly with company size; the 30-minute reference `staleTime` hides it after first load, but first load and every invalidation pay in full.
**Fix.** `profile=picker` projections everywhere (89 queries already use a slim profile); server-side aggregates for summaries; a lint rule against bare collection keys for the dozen largest endpoints.
**Effort.** L. **Expected gain.** Estimate 50–90% payload reduction on the affected screens.

### FE-12 — The same endpoint is cached under two key shapes — **medium**
**Evidence.** 31 endpoints are queried both as `["/api/x", …]` and as `companyQueryKey("/api/x", companyId, …)`: `/api/locations` 36 plain vs 7 scoped; `/api/ledger-accounts` 27 vs 4; `/api/suppliers` 14 vs 4; `/api/factory/suppliers` 13 vs 4; `/api/factory/bale-products` 12 vs 7; `/api/factory/workers` 7 vs 11; `/api/company-settings` 4 vs 2 (`pages/pos/hooks/usePosQueries.ts` plain, `app/useAuthenticatedAppData.ts:64` scoped). Different keys are different cache entries: both fetch, `setQueryDefaults([prefix])` and cache writes apply to one, and the boot prefetch misses (FE-07). 39 keys embed the query string in the URL element, which defeats prefix invalidation.
**User impact.** Estimate 1–4 redundant reference downloads on screens that mix old and new components.
**Fix.** One key factory (`lib/queryKeys.ts`), one shape per endpoint, a lint rule against raw `"/api/…"` keys.
**Effort.** M. **Expected gain.** Fewer duplicate fetches; narrower invalidation.

### FE-13 — Mutations fan out to 8–31 invalidations, then the realtime echo does it again — **medium**
**Evidence.** 1,551 `invalidateQueries` calls; 54 functions contain ≥ 8. Worst: `pages/factory/factorypayrolltab/useFactoryPayrollMutations.ts` (31), `factory/production-raw-stock/useRawStockRecalculateApply.ts` (17), `factory/factory-suppliers/useFactorySuppliersMutations.ts` (16), `factory/daybook/useFactoryDaybookActions.ts` (15), `pos/useRetailPOSCatalog.ts` (15), `vouchers/stock-transfer-form/useStockTransferFormMutations.ts` (15), `vouchers/useVoucherSaveMutation.ts` (14 + 14). Nine calls pass no filter and invalidate the whole cache: `pages/BulkStockCorrection.tsx:77`, `factory/FactoryRefStockTransfer.tsx:89,98`, `factory/FinalizedContainerReferenceDialog.tsx:50`, `factory/factoryinsurance/components/InsuranceClearDialog.tsx:39`, `factory/useFactoryLoadingDispatchPosting.ts:132`, `factory/useFactorySupplierReturns.ts:167`, `properties/property-rental/components/HadiRentalUnlinkButton.tsx:46`, `retail/retailInventoryRecordActions.ts:47`. Prefix keys `["/api/vouchers"]` (43 uses) and `["/api/factory/suppliers"]` (30) match every sub-resource. The same write then arrives over the WebSocket and invalidates again.
**User impact.** Estimate 5–20 requests per save on hub pages, potentially twice.
**Fix.** Per-domain invalidation helpers; skip the realtime echo for the originating client (the socket already sends `realtime:identify` with a `clientId`); scope the nine bare calls.
**Effort.** M. **Expected gain.** Roughly halves post-save bursts.

### FE-14 — App-wide contexts publish a new object on every render — **medium**
**Evidence.** Unmemoised `value={{…}}` in `contexts/CompanyContext.tsx:193`, `ConnectivityContext.tsx:254`, `CurrencyContextValueProvider.tsx:117`, `DateFormatContext.tsx:101`, `LocationContext.tsx:33`, `CursorNavContext.tsx:35`, `components/ThemeProvider.tsx:29`. `DateFormatContext.tsx` also recreates its four formatter functions each render. Consumers: `useCompany` 329 files, `useCurrencyContext` 99, `useDateFormat` 74. There are 11 `memo(` calls in the client, so nothing below bails out.
**User impact.** Any provider state change (CompanyProvider's session check on tab focus, a preferences refetch) re-renders every consumer; on a page with a few hundred rows calling `formatAmount`/`formatDisplayDate` that is a full table re-render (estimate 20–100 ms) for no visible change.
**Fix.** `useMemo` each value, `useCallback` the formatters, split CompanyContext state from actions.
**Effort.** S. **Expected gain.** No app-wide re-render on focus/refetch.

### FE-15 — Voucher forms subscribe to the whole form on every keystroke — **medium**
**Evidence.** `pages/VouchersFormModel.ts:151` `const allFormValues = form.watch();` and `pages/vouchers/journalform/useJournalFormState.ts:211` `const allJournalValues = journalForm.watch();`, each feeding a draft-autosave effect. A no-argument `watch()` at the top of the form model re-renders the entire payment/receipt/journal workspace on every field change and returns a new object each time, so the effect also runs every keystroke. 70 other `.watch(` calls are field-scoped; `useWatch` is used once.
**User impact.** Voucher entry is the most-used data-entry screen; with a multi-row journal, each keystroke re-renders every row (estimate 10–40 ms per keystroke on low-end devices).
**Fix.** `form.watch(callback)` subscription (no render) or `useWatch` inside a small autosave component.
**Effort.** S. **Expected gain.** Typing cost independent of form size.

### FE-16 — Large tables render every row; virtualization covers three screens — **medium**
**Evidence.** No virtualization dependency. `hooks/useBoundedTableRows.ts` (rAF-throttled, passive listener, print-aware) is used only by Daybook, account transactions (`pages/accounts/useAccountTransactionRowsState.ts`) and `pages/git-containers/ContainerTable.tsx`. 505 files map arrays into rows; 99 contain a paging/slice/window marker. Sampled: `pages/vouchers` 0 of 6 table files bounded, `pages/analyticslegacy` 2 of 12, `pages/location-inventory` 2 of 9, `pages/factory/factorystockallocationv5` 1 of 5. 332 `key={index}` usages. No `startTransition` anywhere.
**User impact.** Screens that load a whole collection (FE-11) mount thousands of rows: estimate 0.3–2 s commit on phones for 2–5k rows. **Unverified** per page — needs production row counts.
**Fix.** Apply the existing hook (or `@tanstack/react-virtual`) inside the shared `components/ui/table.tsx` above ~150 rows; record-id keys in data tables; `startTransition` for filters.
**Effort.** M. **Expected gain.** Constant-time row mounting on the heaviest reports.

### FE-17 — All Excel/PDF/screenshot generation runs on the main thread — **medium**
**Evidence.** `new Worker(` does not occur in `client/src`. ExcelJS workbooks are built in page code (48 importers of `excelHelper`); jsPDF + autotable in 4 modules; html2canvas in 8 modules plus `html2canvas-pro` in `hooks/screen-feed-sanitize-clone.ts`.
**User impact.** Exporting 5–20k styled rows freezes the tab for an estimated 1–5 s.
**Fix.** Build workbooks in a module worker, or route large exports to the existing server export pipeline (`/api/export/start`).
**Effort.** M. **Expected gain.** No UI freeze on export.

### FE-18 — Duplicate libraries — **low/medium**
**Evidence.** Spreadsheets: `exceljs` (930 KB), `xlsx-js-style` (863 KB, 5 sites), `@fortune-sheet/react` (2.71 MB, one page). Screenshots: `html2canvas` (8 sites) and `html2canvas-pro` (1 site). `motion` is a runtime dependency with zero imports in `client/src`. Not duplicated: one date library (`date-fns`, 90 named-import sites), one chart library (`recharts`, 7 static sites, all in lazy pages), one icon set (no wildcard imports), jsPDF/html2canvas/zxing dynamic-only.
**Fix.** Port the five `xlsx-js-style` sites to ExcelJS, standardise on one html2canvas, remove `motion`.
**Effort.** M. **Expected gain.** −863 KB and −408 KB of lazy code.

### FE-19 — Service worker and HTTP caching gaps — **low/medium**
**Evidence.** `client/public/sw.js`: `networkOnlyApi` refetches every `/api/*` GET with `cache: "no-store"`; `queryClient.ts` forces `no-store` on company-owned reads; ETags are disabled server-side, so there are no conditional requests. `MAX_STATIC_CACHE_ENTRIES = 200` with FIFO eviction against 594 emitted assets; `putBounded` calls `cache.keys()` on every insert. `APP_SHELL` precaches the 263 KB 512 px icon on every `CACHE_VERSION` bump. The worker is registered twice (`main.tsx` and `registerServiceWorker.ts`). Good: hashed assets are cache-first and served `immutable` (`server/startup/staticServing.ts:39`); gzip compression is on.
**User impact.** Every refetch is a full body; offline, chunks evicted from the 200-entry cache fail to load.
**Fix.** Raise or size-bound the cap, drop the per-put `keys()` scan, recompress the icon (< 30 KB), register once; consider weak ETags for large reference endpoints.
**Effort.** S. **Expected gain.** Smaller install, more reliable offline shell.

### FE-20 — Performance fixes live in build-time source rewrites — **medium (delivery risk)**
**Evidence.** `vite.config.ts` loads `heavyListPaginationPlugin`, `phase1PaginationPlugin`, `lazyHeavyImportsPlugin`, `salesReportInvalidationPlugin`, optional `salesReportBandwidthPlugin`; 2,009 LOC under `build/`. They `replaceExactly()` literal strings in named page files and throw when the target is missing (`build/viteLazyHeavyImportsPlugin.ts:11-18`), with growing "already integrated" detection (`vitePaginationGuardPlugin.ts:16-31`). The sales-report transform is off by default because it broke the report (`vite.config.ts:47-52`).
**User impact.** Indirect: the code that ships is not the code developers read; a refactor of a target file fails the build.
**Fix.** Commit each transform's result to source and delete the plugin.
**Effort.** M.

### FE-21 — No client-side performance measurement; the "performance" checks assert source text — **medium**
**Evidence.** `scripts/verify-performance-certification.mjs` (85 lines) only checks that marker strings exist in a runner script, two docs, a workflow and `package.json`. `scripts/audit-ui-performance-routes.mjs` builds a TSV of registered routes and diffs it against a committed snapshot; it times nothing. `scripts/verify-bandwidth.mjs` (340 lines) is `requireText`/`rejectText` over source files. `scripts/run-performance-production-certification.mjs` launches Puppeteer and logs in, but its pass/fail data is the server's `/api/health/performance.json` latency window. No `web-vitals`, `PerformanceObserver` or long-task collection in `client/src`; no Lighthouse step in `.github/workflows`. The real guards are `build/viteBundleBudgetPlugin.ts` (byte budgets that fail the build) and `viteInitialChunkAuditPlugin.ts` (bans named heavy modules from startup).
**What they miss.** LCP/INP, CSS size, requests per route, long tasks, large-table render time, Arabic/French translation cost, idle polling volume; and the audit plugin's marker list has no entry for `shared/schema` or `drizzle-orm` (FE-01).
**Fix.** Report web-vitals through the existing `clientObservability` channel; a browser sweep over the 11 `hotPaths` recording request count, bytes, LCP and long tasks against budgets; a CSS budget.
**Effort.** M.

### FE-22 — Typecheck and lint are monolithic — **medium (delivery speed)**
**Evidence.** `tsconfig.json`: one project, `include: ["client/src/**/*", "shared/**/*", "server/**/*"]` = 8,350 non-test files / 1.22M LOC; no `references`; `incremental: true` with `tsBuildInfoFile: "./node_modules/typescript/tsbuildinfo"`, which `npm ci` deletes. `npm run check` = `tsc --noEmit` on TS 6.0.2 with a 4 GB heap; the pre-push hook runs the whole program even for a branch deletion and has run out of memory (`.agents/memory/pre-push-typecheck-oom.md`). `@typescript/native` (`npm:typescript@7.0.2`) is installed and used by no script. Measured: typecheck 44 s, lint 77 s with 6 GB. There are no client→server relative imports, so a split is not blocked.
**Fix.** Three referenced projects (`shared` composite; `client` and `server` referencing it) with `tsc -b`; build-info in a cached `.cache/`; skip the hook when no `.ts/.tsx` changed; trial the installed TS 7 compiler for pre-push; ESLint `--cache`.
**Effort.** M. **Expected gain.** Warm checks in seconds; memory per project roughly halved.

### FE-23 — Minor items — **low**
- `lib/queryClientGetQueryFn.ts`: the query timeout is 300,000 ms but the error says "timed out after 30 seconds"; a hung request spins for five minutes.
- Global `refetchOnMount: false` with a 15 s "live" `staleTime`: stale data is not refreshed on navigation unless a realtime event or one of 24 overrides intervenes. Cheap, but it is why mutations over-invalidate.
- zod runs `jitless` (`lib/zodJitless.ts`, for CSP): interpreted validators; avoid validating large API lists with it.
- Undebounced server searches (verified): `pages/factory/FactoryFinalizedSaleReturns.tsx:50` → `useFactoryFinalizedSaleReturnsState.ts:98`; `pages/TicketManagementTicketForm.tsx:165` → `useTicketFormState.ts:76` (≥ 2 chars). 24 query keys take a search-like value in files with no debounce, several of them button-submitted. 66 files do debounce.
- `client/public/labels/hmd-red.jpg` is 2.22 MB; the other four label backgrounds are 34–100 KB.
- Per-row queries: 14 heuristic hits, none a real N+1 (`RoleSummaryRow` shares one key per company).
- `getBoundingClientRect` 23 sites, 7 scroll and 11 resize listeners: not reviewed individually (unverified).

---

## (c) What is genuinely good

- **Route-level code splitting is thorough.** 298 dynamic-import targets; every page except the intercompany editors is lazy; `lazyRetry` retries a failed chunk three times with a timeout before stale-asset recovery.
- **Enforced bundle budgets.** The build fails on per-chunk and per-shell static-graph overruns, and named heavy modules are banned from startup. The 12 s build is fast.
- **English startup carries only a 40 KB translation core.**
- **Sensible QueryClient defaults.** No focus/reconnect/mount refetch, no retry on real failures, tiered `staleTime` by endpoint family (live 15 s, default 5 min, access 5 min, settings 15 min, reference 30 min), `gcTime` 30 min, `visibleTabInterval` on most polls.
- **Realtime invalidation design:** topic-based, location-scoped, debounced 400 ms, active-queries-only, deferred while hidden, one shared socket with jittered backoff. The weakness is coverage (FE-06).
- **Deferred non-critical UI** via `requestIdleCallback` (chat widget, notes, shortcuts, remote support).
- **Fonts:** self-hosted variable woff2, `font-display: swap`, unicode-range subsets, preload for the 48 KB Latin file.
- **Hashed assets** are `immutable` and cache-first; HTML is network-first; updates never auto-reload a tab with unsaved work.
- **jsPDF, html2canvas, zxing and recharts stay out of startup**; Tailwind's class scanning is clean (39 stray classes of 5,083).
- **Small files, tame effects** (max 6 effects per file); the pages already fixed (Stock Items, Bales History, Daybook, account statement) are properly server-paged.
- **Client-side N+1 is essentially absent.**

---

## (d) Score: 54 / 100

| Area | Weight | Score | Why |
|---|---|---|---|
| Startup path | 20 | 9 | ~501 KB gz first page; 758 KB blocking CSS; ~21 boot requests in a 6-step waterfall; DB schema, Dexie and seasonal code on the path |
| Code splitting | 15 | 10 | Excellent route splitting and budgets; undermined by static ExcelJS in 42 chunks, the schema barrel, vendor mega-chunks and the translator behind a nav tap |
| Data fetching | 25 | 12 | Good defaults and realtime design; 44% blanket invalidations, mixed key shapes, 2.3% pagination, 8–31-way fan-out, 12.7 idle requests/min |
| Rendering | 15 | 8 | Unmemoised global contexts, whole-form `watch()` on vouchers, 3 virtualized screens, index keys, no workers, DOM translator for AR/FR |
| Network | 15 | 9 | Immutable assets, gzip, slim profiles in places; no API revalidation, ten fetch wrappers, triple JSON parse, WS + SSE per tab |
| Tooling and measurement | 10 | 6 | Real bundle budgets and a 12 s build; no client metrics, text-assertion "certification", monolithic 44 s typecheck and 6 GB lint |

### Suggested order

1. S, days: nav-sheet translator import (FE-03.1), context memoisation (FE-14), voucher `watch()` (FE-15), heartbeat visibility gate and Christmas poll (FE-08), classifier typo and obvious "none" families (FE-06), seasonal/offline lazy imports (FE-09).
2. M, weeks: schema out of the client (FE-01), ExcelJS facade (FE-02), CSS colour-fallback pass (FE-04), drop vendor mega-chunks (FE-05), bootstrap endpoint (FE-07), key factory (FE-12), web-vitals and a route sweep (FE-21).
3. L and beyond: single fetch pipeline (FE-10), pagination by endpoint (FE-11), render-time i18n (FE-03.3).
