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

Settings is a 190-file tab host (`client/src/pages/settings/Settings.tsx` already renders one tab per section). The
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
their drafts and mutations, one component per dialog (the three name dialogs share `FileStorageNameDialog`); `FileStorageTabContent` takes 6 typed props and emits `onFileAction({ kind, file })`.

### Settings metrics

| Scope | Metric | Before | After |
|---|---|---|---|
| Data Tools (tab + `datatoolstab/`) | files / lines | 27 / 4,960 | 25 / 4,182 |
| | largest returned bag | 88 | 14 (`useLocationCostPriceOverrideState`, untouched) |
| | most `useState` in one function | 38 | 12 (`SilentTransferDialog`, its own form) |
| | `ReturnType<typeof use…>` contracts | 9 | 0 |
| | most props at one call site | 14 | 14 (`SilentProductionDialogSection`, now an explicit interface) |
| File Storage (tab files) | files / lines | 6 / 1,121 | 7 / 900 |
| | largest returned bag | 55 | 5 |
| | most destructured props | 33 | 10 (`FileStorageNameDialog`) |
| | most JSX attributes at one call site | 33 | 10 |
| | most `useState` in one function | 19 | 3 (one per dialog) |
| | `ReturnType<typeof use…>` contracts | 2 | 0 |
| Whole Settings module (`Settings.tsx`, `useSettingsState.ts`, `settings/`) | files / lines | 191 / 28,656 | 190 / 27,657 |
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

### 1c. Settings shell (`Settings.tsx`, `SettingsSectionPanel.tsx`, `sections/`)

The page now holds only navigation. `settingsNavigation.ts` lists the sections with their access rule and
resolves the address; `useSettingsAccess` reads the user's rights; `SettingsSectionPanel` loads the chosen
section through `settingsSectionImports.ts`. Each file in `sections/` is a separate download and owns the
state its section needs, so opening one section neither loads nor mounts another. Access rules, tab names and
addresses are unchanged. Test: `tests/ui/settings/settings-sections.test.tsx`.

Left in Settings (not recomposed yet): the users/roles editors (`UserManagementForm` 24 props,
`useRoleFormState` / `useUserDrawerFormState` 12 `useState`), `usePosWhatsAppSectionState` (36),
`ExportCenter` (12 `useState`, a 22-attribute `DailyExportTab`), and 36 remaining `ReturnType<typeof use…>`
prop contracts in smaller tabs.

## 2. Vouchers

### Vouchers server side (4.2)

Before: four `{ done, value }` sentinel step-chains in `server/routes/vouchers` — each step received `req`
and `res`, wrote the refusal itself, and returned `{ done: true, value }` for the route to pass through:

| Route | Before | After |
|---|---|---|
| `POST /api/vouchers/with-entries` | route → `prepareVoucherWithEntriesCreate(req, res)` (277 lines: validation, number/idempotency, insert transaction, audit) → `{ done }` | route parses, authorizes and validates amounts; `createVoucherWithEntries(input): { createdVoucher, createdEntries }` in `server/services/accounting/voucher/voucherWithEntriesCreate.ts` owns the transaction; the step file is deleted |
| `PATCH /api/vouchers/:id/journal` | `validateJournalVoucherEdit(uid, cid, req, res)` → `{ done }` | `validateJournalVoucherEdit({ userId, companyId, voucherIdParam, body })` returns the parsed edit or throws |
| `PUT /api/vouchers/:id/with-entries` | `validateVoucherWithEntriesUpdate(req, res)` → `{ done }`, then `guardVoucherWithEntriesCorrection(…, res, req)` → `{ done, createdEntries }` | `validateVoucherWithEntriesUpdate({ voucherIdParam, companyId, role, body })` and `guardVoucherWithEntriesCorrection({ id, existingVoucher, voucher, username }): void` throw |

Refusals that used to be written by a step are thrown as `RequestRefusal(status, body)`
(`server/lib/requestRefusal.ts`) and sent unchanged by `sendRequestRefusal` at the top of the route's catch,
together with `sendIntercompanyTransferLegRefusal` (the intercompany-leg 409 the steps used to send). Status
codes, bodies, middleware and paths are unchanged, so the route manifests are unchanged; the journal route's
failure log is still skipped for these refusals, as before.

| Measure | Before | After |
|---|---|---|
| `{ done, value }` sentinels in `server/routes/vouchers` | 4 | 0 |
| step functions taking `req`/`res` | 4 | 0 |
| business transaction of with-entries create in `server/routes` | 277-line step file | 0 (service, 291 lines) |

Known upward edges: `voucherWithEntriesCreate.ts` still imports the audit, employee and exchange-rate helpers
from `server/routes/helpers` (moving those helpers is a separate change); the with-entries **update**
transaction (`transfer/with-entries-parts.ts`) is still in the route file — only its step-chain was removed.

Tests: `tests/voucher-edit-validators-boundary.test.ts` (validators called without `req`/`res`, exact refusal
bodies, `sendRequestRefusal`). `tests/erp-notification.test.ts` mocked the deleted step module; its mock now
targets the service (`createVoucherWithEntries`) — the mock is retargeted, not new. Existing voucher route
suites pass: create (`voucher-with-entries-create-route`, `voucher-create-branches-coverage`,
`backend-coverage-accounting-create`, `accounting-idempotency`, `ledger-integrity`, `factory-edge-boundary`,
`backend-coverage-validation`, `audit-trigger`) and edit (`voucher-with-entries-edit-coverage`,
`voucher-edit-integrity`, `accounting-edit-flows`, `intercompany-paired-voucher-http-lock`,
`voucher-patch-role-guards-db`, `ledger-safety-routes`, `container-offload-charge-voucher-edit`,
`pc-sync-offline-journal-edits`, `fiscal-period-close-reopen`, `vouchers`, `whatsapp-triggers`, `stock-paths`).

### Vouchers page (4.1, `client/src/pages/Vouchers.tsx`)

Before: four pass-through layers, each destructuring the previous one's bag and re-returning it —
`useVouchersFormState` (13 `useState`, returns 68) -> `useVouchersFormModel` (returns 69) ->
`useVouchersEntryState` (returns 28 plus the whole previous bag as `f`) -> `useVouchersModel` (returns 87).
`VouchersWorkspace` took `m: ReturnType<typeof useVouchersModel>` and rendered the Payment and Receipt forms
as two near-identical blocks of 48 and 39 JSX attributes.

After:

| Unit | Owns | Contract |
|---|---|---|
| `useVoucherWorkspaceShell(posUser)` | company, mode, POS, `?edit=` link, voucher-type navigation | `VoucherWorkspaceShell` (19 fields) |
| `usePaymentReceiptEditor(shell)` | composes the three hooks below | `PaymentReceiptEditor` (`paymentReceiptEditorTypes.ts`), grouped: `accounts`, `paymentAccount`, `picker`, `rate`, `draft`, `fx`, `submit`, `output`, `createAccount`, `whatsappPrompt` |
| `usePaymentReceiptBase` | picker/rate state, on-demand account queries, retail redirect, form, hydration | internal |
| `usePaymentReceiptForm` | react-hook-form, totals, posting currency/rate, draft autosave | `PaymentReceiptForm`; the rule `paymentPostingTerms` is pure |
| `usePaymentReceiptPicker` | sidebar list, balances, account/amount handlers | `paymentAccount` + `picker` groups |
| `usePaymentReceiptPosting` | intercompany pairing, FX wallet, save mutation, print/export | `fx`, `submit`, `output` groups; the submit flow is the plain `submitPaymentReceipt(data, deps)` |
| `PaymentReceiptVoucherPanel` | draft/rate bar + the shared form, once for both tabs | `kind`, `editor` + 2 flags; `paymentReceiptTabProps(kind, editor)` maps to the form's props |
| `VoucherWhatsAppPromptDialog` | the statement prompt and its send mutation | `prompt`, `setPrompt`, `appMode` |

The four pass-through files are deleted. The panel is keyed by tab, so switching Payment <-> Receipt
remounts the form exactly as the two separate blocks did. The form and its draft keep living at page level
(the same lifetime as before), and every query key, request, toast and test id is unchanged.

| Scope | Metric | Before | After |
|---|---|---|---|
| Vouchers page files (6 before, 12 after) | files / lines | 6 / 1,252 | 12 / 1,363 |
| | largest returned bag | 87 | 19 (grouped `PaymentReceiptEditor`); the 38-key `paymentReceiptTabProps` feeds the unchanged 48-prop `PaymentReceiptTab` |
| | most JSX attributes at one call site | 48 | 8 |
| | JSX elements with >= 15 attributes | 2 | 0 |
| | most `useState` in one function | 13 | 6 |
| | `ReturnType<typeof use...>` contracts | 2 | 0 |
| Whole Vouchers module (page files + `pages/vouchers/`) | files / lines | 97 / 14,632 | 103 / 14,743 |
| | JSX elements with >= 15 attributes | 7 | 5 |
| | max JSX attributes | 48 | 23 (`JournalEntriesEditor`, untouched) |
| | `ReturnType<typeof use...>` contracts | 33 | 31 |

Tests: `tests/ui/vouchers/voucher-page-boundaries.test.ts` (posting currency/rate rule, submit checks, the
submit flow with intercompany / FX-wallet / local-supplier branches, draft restore, voucher-type visibility).
Existing suites pass unchanged: `tests/ui/vouchers/*` (15 files), `layout-and-whatsapp-renders`,
`erp-unification-behavior`, `normal-intercompany-voucher`, `cost-center-permission-denied`,
`tests/ui/stocktransfer/*`, `whatsapp-dialog`, `mobile-responsive-pos`.

Second step, the forms inside the page:

| Unit | Owns | Contract |
|---|---|---|
| `useStockTransferFormModel` | composes the hooks below; whether an import dialog is open | the page context plus the groups `lines`, `lookup`, `revisions` |
| `useTransferLines` | the form, its lines and total, the POS source location | `lines` |
| `useTransferLineLookup` | the row in focus, both search lists, the source's stock | `lookup` |
| `useTransferRevisions` | revision history, save as revision, approval | `revisions` |
| `useTransferHydration` | filling the form from the saved transfer | internal |
| `useTransferSaveMutation`, `transferSaveRequests`, `submitTransfer` | checks, missing rates, and the three ways a transfer is sent | plain functions with explicit arguments |
| `dialogs/TransferExcelImport` | the Excel import with its own state and mutations | `services`, `locations`, `open`, `setOpen` |
| `JournalEntriesMobileCards`, `JournalEntriesEditorSection` | the journal lines on phone and desktop | `model`, `scheduleAccountBlur` (were 21 and 23 props) |
| `paymentReceiptTabValues` | the Payment/Receipt form's props with their defaults | handed whole as `tab` to the hero, fields, source account and action bar (were up to 35 props each) |

The seven stock-transfer pass-through files are deleted. The most `useState` in one function there went from
25 to 8, and the flat 91-key bag is now 21 keys. The Excel import's file, preview and notes now live beside
its dialog, which stays mounted with the form, so closing and reopening it keeps them as before. The two
hook-level test files call the write hooks through `tests/ui/stockTransferWriteHooks.ts`; no assertion changed.

Left in Vouchers: `PaymentReceiptTab` keeps its 48 flat props at the outside, because the page mapper and its
tests are written against them; `useJournalFormModel` still returns one flat bag.

## 3. Raw-stock offload (4.2, `POST /api/factory/raw-stock/offload`)

Before: the route ran a step chain. `rawStockOffloadRoutesStep` (which called `parseOffloadRequest`) wrote
refusals to `res` and returned nested `{ done, value }` sentinels with a 59-field bag; inside the
transaction `rawStockOffloadRoutesTx` mutated a shared `offload` object and the bag
(`rso1.commissionRecord`), returned `{ done: true }` to end the continuation-receipt path, and
`rawStockOffloadRoutesTx2` took `req` to build the retirement actor. 19 `done: true` returns across four files.

After: `server/services/factory/rawStockOffload/`

| File | Role |
|---|---|
| `offloadTypes.ts` | `OffloadRequestBody`, `OffloadRequest`, grouped `OffloadPlan` (`request`, `receipt`, `charges`, `costing`), `OffloadActor`, `OffloadStockResult` |
| `offloadRequest.ts` | `loadOffloadRequest(companyId, body)`: company, container id, body-account ownership, receivedKg, container lookup |
| `offloadPlan.ts` | `planContainerOffload({ companyId, body, clientDate })`: fully-offloaded check, FX rate, charge counterparties (`checkOffloadChargeCounterparties`), costing |
| `offloadStockTx.ts` | `writeSubsequentReceiptTx`, `writeFirstReceiptStockTx` (moving average, commission, raw stock, receipt, mix-batch sources, container update), `insertOffloadAdditionalChargesTx` |
| `offloadContainerUpdate.ts` | `firstReceiptContainerUpdate(plan)` (freight / charge / pre-offload column groups) |
| `offloadDaybookTx.ts` | daybook entries of a first receipt |
| `offloadVouchersTx.ts` | pre-offload voucher retirement, freight / other-charges / duty / additional-charge vouchers |
| `rawStockOffloadService.ts` | `offloadContainer(plan, actor)`: one transaction, audit on both paths |
| `offloadCosting.ts`, `offloadCostingTypes.ts`, `subsequentReceipt.ts` | moved unchanged from `server/routes/factory/raw-stock/` (import paths only) |

The route (206 → 66 lines) is: plan → `offloadContainer` → post-commit notification → JSON. Refusals are
`RequestRefusal`s sent by `sendRequestRefusal` before the failure log, so status, body and the absence of
a log line are as before. The session actor (`userId`, `username`, retirement actor) is passed explicitly.
Write order inside the transaction is unchanged; the voucher posting identity is still the raw-stock row id.

| Metric (offload route chain, excluding the moved costing / receipt modules) | Before | After |
|---|---|---|
| `{ done, value }` sentinel returns | 19 | 0 |
| functions over 120 lines | 6 (max 277) | 0 |
| functions over cyclomatic 20 | 3 (max 61) | 0 |
| route file lines / imports of `db` in the route | 206 / 1 | 66 / 0 |
| `vi.mock` calls in `tests/factory-notification.test.ts` | 17 | 16 |

Tests: `tests/raw-stock-offload-plan-boundary.test.ts` (refusals from explicit input, against Postgres;
charge-counterparty rule). Retargeted, same assertions: `tests/factory-notification.test.ts`,
`tests/factory-partial-offload-cost-consistency.test.ts`, `tests/offload-costing-*.test.ts`. The direct
raw-stock writer register (`tests/direct-ledger-stock-writers.remaining.json`) follows the two writers to
their new files. `tests/write-route-guard-sweep.test.ts` lists `POST /api/vouchers`,
`POST /api/vouchers/with-entries` and this route as delegated writers (their route files no longer name the
tables). Existing end-to-end offload suites pass unchanged (offload-fidelity, offload-lifecycle,
canonical-container-offload-journal, container-offload-concurrency, golden-coast-container-offload,
report-endpoint-characterization and others).

Not done: the offload dialog client (`useOffloadFormFields` with 34 `useState`, `useOffloadFormState`,
`OffloadDialog`) is unchanged.

## Ratchet baselines (moved code)

The per-file baselines in `config/ratchets.json` follow the code to its new files (a renamed or moved file is
a new file to each gate): entries of deleted files are removed and the files that received the code carry
their current counts. No section total rises; several fall:

| Section | Before | After |
|---|---|---|
| client-api-url (total) | 3,520 | 3,516 |
| local-formatter | 580 | 580 |
| layering raw-fetch / route-db / vi-mock | 596 / 1,336 / 2,733 | 596 / 1,326 / 2,732 |
| ui raw-export / ad-hoc-dialog-form | 17 / 194 | 17 / 194 |
| code-shape long / complex / jsx-props / hook-bags (item counts) | 3,259 / 1,034 / 195 / 331 | 3,234 / 1,029 / 192 / 320 |
| promise-lint floating / misused | 1,265 / 533 | 1,249 / 517 |

New files meet the code-shape thresholds outright. One pre-existing excess is not from this work:
`SilentTransferValidationIssues.tsx` measured 275 lines against a 222 baseline at the base commit (273 now).
