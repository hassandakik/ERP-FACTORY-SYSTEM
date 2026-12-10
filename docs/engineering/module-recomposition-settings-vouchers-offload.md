# Module recomposition: Settings, Vouchers, raw-stock offload (audit items 4.1 / 4.2)

Audit evidence: `artifacts/engineering/system-audit-20261209/audit-architecture.md` (A1, "Sample verdicts",
appendix top lists) and README items 4.1 / 4.2. The god files had been sliced by size, not decomposed: one
state hook returning 50-90 values, re-destructured and re-returned by 2-4 pass-through hooks, then handed to
components as `model: ReturnType<typeof useXModel>`; on the server, a handler cut into `Step` / `Tx` / `Tx2`
files passing a 50-value context bag and `req` / `res`, with `{ done, value }` sentinels for early responses.

This document covers the Settings, Vouchers and raw-stock offload modules (stream Z). Payroll, location
inventory, POS and stock items are covered separately.

## Target shape (applies to every module below)

- **Feature components own their state.** A dialog keeps its own drafts, flags and mutations. The page keeps
  only what several features share (reference data, the current selection) and *which* dialog to open.
- **Opening a stateful dialog is a request, not shared state.** The page sends a request (a counter, or a
  payload plus a sequence number); the dialog loads it into its own state during the render it arrives in
  (React's "adjust state when a prop changes" pattern, so there is no stale frame and no effect).
  Helpers: `client/src/pages/settings/useDialogRequest.ts`, `client/src/pages/settings/datatoolstab/useOpenOnRequest.ts`.
- **Hooks have narrow, declared return types** (`interface XController`), no `ReturnType<typeof useX>` props.
- **Pure rules are plain functions** (row validation, preview building, CSV parsing) so they are tested directly.
- **Server: thin route + service.** The route parses, authorizes and maps errors to HTTP; a service function in
  `server/services/**` takes typed input (no `req` / `res`), owns the transaction and returns a typed result or
  throws a typed error.

## How the metrics were measured

A TypeScript-AST scan over the module's files (tests excluded): file count and lines; the largest object
literal returned by any function ("largest returned bag"); the largest destructured first parameter
("most props"); the JSX element with the most attributes ("cross-file props at one call site") and the number
of elements with >= 15 attributes; the most `useState` calls in one function; `ReturnType<typeof use…>`
occurrences (implicit hook-shaped contracts); and `if (x.done) return` step sentinels. "Before" is commit
`dcea6663`.

## 1. Settings

Settings is a 190-file tab host (`client/src/pages/Settings.tsx` already renders one tab per section). The
module-level coupling was concentrated in two tabs, which were recomposed:

### 1a. Data Tools tab (`client/src/pages/settings/DataToolsTab.tsx`, `datatoolstab/`)

Before: `useDataToolsImportState` (38 `useState`, returns 88) -> `useDataToolsCostPriceImport` (re-destructures
88, returns 86) -> `useDataToolsImportHandlers` (returns 85) -> `useDataToolsModel` (returns 87) ->
`<DataToolsView model>` -> `<SilentProductionDialog model>`, `<SilentTransferDialog model>`,
`<DataToolsImportDialogs model>`, and `useSilentProductionDialogState({ model })` (returns 32). The cost-price
import state and handlers in that chain were never rendered by any component (dead code) and were removed.

After:

| Unit | Responsibility | Interface |
|---|---|---|
| `DataToolsTab` | page: reference data, chosen stock-import location, one open-request counter per dialog | none (root) |
| `useDataToolsReferenceData` | company, app mode, role, `/api/locations`, `/api/stock-items/light` (same query keys/options) | returns 5 |
| `dataToolsAccess(role, mode)` | `canManageData`, `isDeveloperWorkspace` | pure |
| `DataToolsView` | cards and buttons only | 11 typed props + `children` (dialogs) |
| `StockImportDialog` + `useStockImport(locationId)` | stock import file, validation, upload | 2 props; `StockImportController` (9) |
| `validateStockImportRows` | row rules | pure |
| `SilentProductionDialog` | developer silent production / consumption; owns its 7 form states + inventory query | 3 props |
| `useSilentAdjustmentImport` + `buildSilentImportPreview` | Excel import mode (parse, match, export, apply) | `SilentAdjustmentImportController` (9); pure builder |
| `SilentTransferDialog` | silent transfer; owns its 12 states | 2 props |
| `BulkRenameDialog` | wraps `BulkRenameTab` | 1 prop |

Behaviour kept: each "Open …" button resets exactly the fields it reset before (silent transfer keeps the
chosen source/destination; silent production resets type/location/items/search/done/import mode/preview); the
stock import dialog resets on close; the silent production dialog only exists in the developer ERP workspace
(it rendered `null` elsewhere before). All query keys, request URLs/bodies, toasts and test ids are unchanged.

### 1b. File Storage tab (`client/src/pages/settings/FileStorageTab.tsx`)

Before: `useFileStorageFolderState` (19 `useState`, 7 mutations, returns 55) -> `useFileStorageTabState`
(re-returns 55) -> `FileStorageTab` destructures 55 and passes 33 props to `<FileStorageDialogs>` and 14 to
`<FileStorageTabContent>` (typed as `Pick<ReturnType<typeof useFileStorageTabState>, …>`).

After: `useFileStorageFiles(folder, search)` (queries + folder filter, returns 5), `useFileUpload(folder)`
(returns 3), `useFileDownload()`, `useFilePreview()` (preview + blob-URL lifetime, returns 3) and the pure
`parseCsvPreviewRows`; `FileStorageFolderDialogs` (new / rename / delete folder; props `request`,
`onFolderDeleted`) and `FileStorageFileDialogs` (rename / move / delete file; props `request`, `folders`) own
their drafts and mutations; `FileStorageTabContent` takes 6 typed props and emits `onFileAction({ kind, file })`.

### Settings metrics

| Scope | Metric | Before | After |
|---|---|---|---|
| Data Tools (tab + `datatoolstab/`) | files / lines | 27 / 4,960 | 25 / 4,157 |
| | largest returned bag | 88 | 14 (`useLocationCostPriceOverrideState`, untouched) |
| | most `useState` in one function | 38 | 12 (`SilentTransferDialog`, its own form) |
| | `ReturnType<typeof use…>` contracts | 9 | 0 |
| | most props at one call site | 14 | 14 (`SilentProductionDialogSection`, now an explicit interface) |
| File Storage (tab files) | files / lines | 6 / 1,121 | 7 / 854 |
| | largest returned bag | 55 | 5 |
| | most destructured props | 33 | 6 |
| | most JSX attributes at one call site | 33 | 8 |
| | most `useState` in one function | 19 | 8 |
| | `ReturnType<typeof use…>` contracts | 2 | 0 |
| Whole Settings module (`Settings.tsx`, `useSettingsState.ts`, `settings/`) | files / lines | 191 / 28,656 | 190 / 27,587 |
| | largest returned bag | 88 | 36 (`usePosWhatsAppSectionState`) |
| | most destructured props / JSX attrs | 33 / 33 | 24 / 24 (`UserManagementForm`) |
| | JSX elements with >= 15 attributes | 6 | 5 |
| | most `useState` in one function | 38 | 12 |
| | `ReturnType<typeof use…>` contracts | 47 | 36 |

Tests: `tests/ui/data-tools-dialog-boundaries.test.tsx` (open/reset contract of the self-owned dialogs, page
opens each tool, stock-import row rules, silent-import matching) and `tests/ui/file-storage-tab-behavior.test.tsx`
(rename / move through the file dialogs, leaving a deleted selected folder, CSV preview parsing) — real
modules with `installFakeApi`, no module mocks. Existing `tests/ui/data-tools-page-behavior.test.tsx` and the
Settings render/mount sweeps pass unchanged.

### Settings server side (4.2)

Settings has no step-chained routes. The two Data Tools writes kept their whole transaction (inventory
adjustment, canonical stock movement, perpetual-inventory journal) inside the Express handler:

| Endpoint | Before | After |
|---|---|---|
| `POST /api/inventory/silent-production` | 168-line route file, transaction inline | route (parse, role, body-id ownership, HTTP) + `applySilentProduction(input): { applied }` in `server/services/inventory/silentProductionService.ts` |
| `POST /api/inventory/silent-transfer/apply` | 190-line route file, transaction inline | route + `applySilentTransfer(input): { itemsTransferred }` in `server/services/inventory/silentTransferService.ts` |

Body-id ownership stays in the route (it is authorization, and `companyOwnership` lives under
`server/routes/helpers`, so the services do not gain an upward import). Middleware chains, status codes and
messages are unchanged, so the route manifests are unchanged. Test: `tests/silent-adjustment-services.test.ts`
calls both services directly on the real database; the existing route tests (`erp-stock-paths`,
`body-id-tenant-scope`, `silent-transfer-tenant-scope`, `closing-stock-followups`, `factory-edge-policy`) pass.

Left in Settings (not recomposed in this pass): the users/roles editors (`UserManagementForm` 24 props,
`useRoleFormState` / `useUserDrawerFormState` 12 `useState`), `usePosWhatsAppSectionState` (36),
`ExportCenter` (12 `useState`, a 22-attribute `DailyExportTab`), and 36 remaining `ReturnType<typeof use…>`
prop contracts in smaller tabs.
