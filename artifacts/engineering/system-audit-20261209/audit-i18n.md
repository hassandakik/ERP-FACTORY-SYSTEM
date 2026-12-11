# Audit — Translation / i18n / Localization (incl. RTL)

Repo: /home/user/ERP-FACTORY-SYSTEM. Read-only audit. Scripts and raw outputs: /tmp/claude-0/s/748928416110/scratchpad/i18n/ (extract.mts, cover.mts, dicts.mts, health.mts, attrib.mts, bench.mts, narr.mts, approvedShort.mts, sample*.mts; outputs cover.out, health.out, attrib.out, dicts.out, conflicts.json, samples.json).

STATUS: FINAL. Items I could not confirm are marked "unverified" inline. Counts come from static analysis and from running the real client translation runtime in Node; nothing was rendered in a browser.

---

## (a) How translation works at runtime

Languages: `en`, `ar` (only RTL), `fr` — `shared/applicationLanguageContract.ts:1-17`. There is NOT one translation API. There are five mechanisms:

| # | Mechanism | Entry point | Size / usage |
|---|-----------|-------------|--------------|
| 1 | Typed key catalog `t("dotted.key")` | `client/src/contexts/ApplicationLanguageContext.tsx:180` -> `translateApplicationText` `client/src/i18n/applicationTranslations.ts:692`; fr/ar loaded with dynamic `import()` (`:669-690`) | 608 keys (en/ar/fr parity 608/608/608). 484 `t("...")` call expressions; 29 files destructure `t`; 107 files use the language hooks (of ~3,960 client source files). No interpolation or plural support (callers do `.replace("{page}", ...)`, `client/src/pages/stockentryhistory/utils.tsx:60`) |
| 2 | ~28 per-feature key/"copy" modules, each with its own function and shape (`translateFactoryStaffTrackingText(key, lang)`, `bonusText`, `duoMobileText`, `getSupplierReturnsCopy(lang)`, `getExcelAppearanceCopy`, ...) | `client/src/i18n/*Translations.ts` | ~1,700 entries; imported by 1-13 files each (e.g. factoryStaffTracking 13, pressingUi 7, remoteSupportPhase5 7) |
| 3 | **DOM literal translator (the main mechanism)**: English is rendered by React, then a `MutationObserver` + `TreeWalker` rewrites text nodes and the `aria-label` / `title` / `placeholder` attributes in place | `client/src/components/ApplicationInterfaceTranslator.tsx:116-160` (observer on `#root`, `childList+subtree+characterData+attributes`, batched per animation frame; separate observers per Radix portal `:86-114`). Mounted only when language != en (`ApplicationLanguageContext.tsx:190-194`) | Lookup = `translateApprovedInterfaceText` (`ApplicationInterfaceTranslatorHelpers.ts:144-181`): a chain of **27 dictionaries tried in fixed priority order, first hit wins**. ~18,800 entries / 18,075 distinct English strings |
| 4 | Regex/template matching inside mechanism 3: English entries are *source-code fragments* such as `"${data.imported} items imported"`; they are compiled to `^(.*?) items imported$`-style matchers (`phase3TemplateTranslationRuntime.ts:68-95`, `reportsExportsPhase6Translations.ts:46-63`, same code copy-pasted in phase 4/5/7/wave8/mainCatchUp) plus 12 hand-written regex rules (`sharedUiPhase3Translations.ts:33-166`) | — | 906 template entries in the phase-3 data alone; +38 (phase 6), +16 (phase 5), +42 (phase 4), +162 (phase 7), +59 (wave 8) |
| 5 | Server side | `server/i18n/` = 4 files, 7 KB total; almost all API messages are English literals that mechanism 3/4 re-translates in the browser by text match (`backendMessagesPhase7Translations.json`, 861 entries). A sixth label system exists for factory documents (`server/services/factoryDocumentLanguage.ts`) | ~5,000 English response literals; see F-11 |

Rules of the DOM translator (`ApplicationInterfaceTranslatorHelpers.ts`):
- Hard-excluded (never touched): `code, pre, [contenteditable], [data-no-translate], [data-business-value], [data-stock-name] ...` (`:49-67`).
- A text node is translated only if its parent is inside an "eligible" element — `button, label, legend, th, h1-h6, nav a, [role=button|menuitem|option|tab|columnheader|heading], [data-i18n-ui]` (`:76-95`) — **or** the text is "approved": known to one of 19 dictionaries (`:117-137`). Approved text is translated anywhere, **including inside `<td>` and `<option>`** (`:206-207`).
- 8 of the 27 dictionaries (sharedInterface, tabsFilters, voucherKpi, accountingDocument, applicationLiteral, factoryProductionPlanner, factoryInsurance, automaticPriorityPrinting) are not "approved", so their entries do nothing in a `<p>`, `<span>` or `<div>`.
- Reverse aliases: every dictionary also indexes its Arabic and French values so text can be translated back; `canonicalEnglishLabels.ts` exists only because French "Stock" (= Inventory) collided with English "Stock" and renamed a sidebar item in English.

Persistence and document attributes (good): language is per user (`GET/PUT /api/language-preference`), mirrored to localStorage `erp.application-language` and a cookie (`ApplicationLanguageContext.tsx:64-68`), synced across tabs; `<html lang>` and `dir` are set on `html` and `body` (`applicationDirection.ts:23-34`).

How a developer adds a string today: write an English literal in JSX; then (a) hope it is in an eligible element, (b) add `{en, ar, fr}` to one of ~35 files — which one decides priority and whether it works outside buttons/labels/headings, (c) if the string has interpolation, add the *source expression text* as the key and hope the regex matches, (d) if it shows a business value, add `data-business-value`. Nothing fails at compile time if any of this is missed.

---

## (b) Metrics

### Coverage (real number: literals in source vs what the live runtime returns)
Method: TypeScript-AST extraction of user-visible literals from 3,880 non-test client files (JSX text, string JSX expressions, `placeholder/title/label/aria-label/description/...` props, `toast({title, description})`, object `label/header/title/message`, `alert/confirm`, zod messages) = **30,730 literal occurrences, 17,504 distinct**; each was passed through the real `translateApprovedInterfaceText()` loaded in Node (catalogs + sack catalog installed). `${...}` in template literals replaced by sample values. Command: `tsx extract.mts && tsx cover.mts && tsx same.mts`.

| Module | Literals | Any dictionary hit | French text actually changes | Arabic output contains Arabic |
|---|---:|---:|---:|---:|
| ALL | 30,730 | 71.8% | 62.8% | **63.3%** |
| factory | 11,642 | 70.6% | 60.3% | 60.6% |
| ERP root pages | 10,293 | 71.1% | 62.1% | 62.6% |
| components | 2,939 | 73.6% | 65.2% | 67.0% |
| settings | 1,999 | 68.0% | 60.3% | 57.9% |
| retail | 1,211 | 81.7% | 78.8% | 79.7% |
| pos | 1,105 | 76.8% | 69.0% | 70.3% |
| properties | 648 | 70.5% | 60.6% | 65.1% |
| payroll | 620 | 79.8% | 71.5% | 72.9% |
| lib/hooks/app | 211 | 85.8% | 78.7% | 75.8% |

- By **distinct** string: Arabic 8,489 / 17,504 = **48.5%**; French (changed) 9,064 = 51.8% (French is a few points higher in reality because words like Date, Total, Notes, Type, Code are legitimately identical; about 1,100 occurrences).
- "Any hit" overstates coverage: 2,429 Arabic results are byte-identical to English (e.g. `Weight (kg)` x60, `bale` x19, `Ledger` x8, `Enabled`, `Update`, `Present`, `Deselect All`), partly because catch-all templates like `${row.name} (${row.account_type})` -> `{0} ({1})` "match" anything ending in `)` and return it unchanged.
- Context loss: of 20,166 JSX text/expression literals, 8,404 sit in plain `<p>/<span>/<div>`, where only "approved" dictionaries apply. Estimated effective coverage after context rules: ~67% of occurrences get a hit (before removing identity results), so **realistic translated share is roughly 58-62% of occurrences per language** (same-file JSX ancestry only; approximation).
- By kind: toasts 86% hit, object labels 90%, JSX text 72.5%, attributes 68.7%, string expressions in JSX (ternaries etc.) 42.7%; template-literal attributes 10.7%.
- Files: 2,405 files contain literals; only 677 are fully covered. Worst-40 list in section (f).
- 29.8% of all covered occurrences (4,020 distinct strings) come from one machine-generated file, `data/phase3RemainingTranslations.json#completionInventory` (8,326 entries, 1.7 MB) — see F-03 for its quality.
- The repo's own audit (`scripts/audit-i18n.mjs`) reports 29,662 candidates and only 3,079 actionable (10%), because 25,419 literals are excluded merely for existing in a dictionary; details in the audit subsection below and F-09.

### Dictionary health (`tsx dicts.mts && tsx health.mts`)
| Metric | Value |
|---|---:|
| Translation files in client/src/i18n | 83 (.ts) + 8 JSON = 3.5 MB on disk; JSON data 2.44 MB |
| Entries total / distinct English | 18,799 / 18,075 |
| Key catalog parity (en/ar/fr) | 608 / 608 / 608, no missing or extra keys |
| Nested "copy" objects parity (7 files, 383 leaves) | 0 missing |
| Empty values | 0 |
| fr identical to en (wordy strings) | 315 |
| ar identical to en | 951 (939 in the generated inventory) |
| ar value with no Arabic letters at all | 1,143 |
| ar value mixing in untranslated Latin words (after allow-list of ERP/PDF/USD etc.) | 584 |
| Placeholder problems | 87 flagged by my counter; about half are false positives (hand-written files keep `${...}` in all three languages). Real ones: 59 generated entries whose ar/fr still contain raw `${...}` source, of which ~42 are truncated source fragments copied unchanged into ar and fr |
| Distinct source literals whose Arabic-mode output is *altered English* (no Arabic letters) | 165 |
| Distinct source literals translated only partially (Arabic mixed with 2+ leftover English words) | 280 |
| JSX text nodes that are sentence fragments split around `{expressions}` | 2,764 of 16,769 (16.5%); 1,001 have a dictionary hit |
| HTML in translations | 0 |
| English strings > 200 chars | 25 |
| English strings defined more than once | 542 (724 surplus entries; 535 across files) |
| ...with conflicting Arabic / French | 270 / 208 (321 either) |
| Single-word / two-word exact entries that are "approved" (rewritten even inside table cells and options) | 756 / 3,185 |

### RTL (grep over client/src *.tsx/*.ts, tests excluded)
| Physical (not flipped) | Count | Logical | Count |
|---|---:|---|---:|
| `ml-*/mr-*` | 2,001 | `ms-*/me-*` | 22 |
| `pl-*/pr-*` | 310 | `ps-*/pe-*` | 11 |
| `left-*/right-*` | 249 | `start-*/end-*` | 5 |
| `text-left/text-right` | 3,927 | `text-start/text-end` | 14 |
| `border-l/border-r` | 410 | `border-s/border-e` | 4 |
| `rounded-l/r/tl/...` | 19 | `rounded-s/e` | 0 |
| inline `textAlign:"left|right"` | 53 | `rtl:` variants | 3 |
| **Total physical** | **~6,970** | **Total logical** | **~59 (0.8%)** |

Icon-with-margin pattern (`mr-2 h-4 w-4`): 1,293. Directional icons (`ChevronRight/Left`, `ArrowRight/Left`, `Chevrons*`): 241 JSX uses; mirrored via `data-directional-icon` or `rtl:`: 8. Radix `DirectionProvider`: 0. Arrow glyph `→` in UI strings: 245.

### Locale formatting (grep over client/src and server, tests excluded)
| Item | Count |
|---|---:|
| Client `toLocaleString/DateString/TimeString` calls | 768 |
| ...with a hardcoded `"en-*"` locale | 237 |
| ...with no locale / `undefined` (browser locale, not the app language) | ~500 |
| Client `Intl.NumberFormat/DateTimeFormat` | 55, of which 34 hardcode `en-*` |
| Locale literals in client | `en-US` 137, `en-CA` 120, `en-GB` 24, `fr-FR` 1, `ar-SA` 1 |
| Formatting calls that receive the application language | 0 found (6 pass a variable named `locale`) |
| `Intl.PluralRules` / `RelativeTimeFormat` / `ListFormat` | 0 / 0 / 0 |
| Hand-written plural ternaries (`n === 1 ? "x" : "xs"`) | 307; strings containing `(s)` | 369 |
| Files importing `date-fns` / importing `date-fns/locale` | 89 / 0 (month names always English: `dd MMM yyyy` x22) |
| Files using the per-user date-format setting (`DateFormatContext`; MM/DD/YYYY or DD/MM/YYYY, `shared/schema/users.ts:139`) | 76 |
| `.toFixed(` | 485 |
| `style: "currency"` | 17; hardcoded `currency: "USD"` 42; `` `$${...}` `` prefix 40 |
| `numberingSystem` / `-u-nu-` (Arabic digit policy) | 0 |
| Server `toLocale*` calls / hardcoded `en-*` | 134 / 63; server `Intl.*` 32, 30 hardcoded `en-*` |

### Server messages (`server.mts`, regex extraction + real client runtime)
| Item | Count |
|---|---:|
| `res...json({ message|error: "English literal" })` in server | 4,998 (1,845 distinct) |
| ...that the browser dictionary can turn into Arabic by text match | 87.5% of occurrences, 77.8% of distinct |
| `throw new Error("literal")` in server | 2,072 with spaces (2,560 total); 51.6% matchable |
| Coded errors (`code: "UPPER_SNAKE"`) | 990 |
| Server files that know the user's language | 1 (`server/routes/auth/languagePreferenceRoutes.ts`); `server/i18n` = 4 files / 7 KB |
| WhatsApp/e-mail sender files / language-aware | 34 / 1 |
| pdfkit generator files / with Arabic font + shaping (Amiri + arabic-reshaper + bidi-js) | 21 / 8 |
| Client jsPDF files / with an Arabic-capable font | 4 / 0 |
| Puppeteer HTML->PDF files / setting `dir` or `lang` | 7 / 0 |
| Server Excel exporters / setting `rightToLeft` | 69 / 1 (`server/services/buildCanonicalInvoiceExcel.ts:35`) |

### The repo's own audit (`node scripts/audit-i18n.mjs --no-enforce --json-out ...`, run to scratchpad)
29,662 candidates; 3,079 actionable; 26,583 "reviewed exclusions", of which **25,419 are `compatibility-covered`** — i.e. the English string merely exists in some dictionary file (`scripts/audit-i18n.mjs:230-262, 281-283`). The rest: sql-or-code 601, non-linguistic 184, acronym-or-code 177, technical-identifier 134, other 68. So the audit's implied coverage is 89.6%; the measured real figure is ~63% (see F-09 for why).
### Bundle
- Build measurement supplied by the coordinator: lazy chunk `ApplicationInterfaceTranslator` = 2.29 MB raw / 630 KB gzip; `applicationTranslations` (35 KB, English keys) is preloaded on first paint.
- The chunk is loaded by every Arabic or French user at startup (`ApplicationLanguageContext.tsx:36-43`) and contains English + Arabic + French for all ~18,000 strings in one file (entries are `{en, ar, fr}` objects), so each user downloads the other language too; on load it builds ~27 Maps and compiles roughly 1,200 templates x 3 languages into RegExps.
- English users do not download it (`vite.config.ts:119-122` deliberately keeps i18n out of a shared chunk). Small leak: `releaseDebtEnglish()` is an identity function exported from `finalCloseoutTranslations.ts` (15 KB of ar/fr) and statically imported by 20 files; per-feature modules (mechanism 2, ~1,700 entries) also ship all three languages inside their feature chunks.

---

## (c) Findings

### F-01 — Translation is done by rewriting the DOM after render, by matching English text (critical, architecture)
Evidence: `ApplicationInterfaceTranslator.tsx:116-160`, `ApplicationInterfaceTranslatorHelpers.ts:144-222`. Only ~1,160 JSX expressions in the whole client go through a key API (heuristic count), against 30,730 raw literals.
Consequences that are measured, not theoretical:
- Any English copy edit silently drops the translation (the English string *is* the key); nothing fails in the compiler or tests.
- Same English, different meaning cannot be distinguished: `"No"` -> French `Numéro` (the boolean "No" in a cell becomes "Number"), `"Order"` -> `Ordre`/`الترتيب` (sort order, also used for purchase orders), `"Change"` -> `Variation` (POS cash change), `"Resume"` -> French `Résumé` / Arabic `الاستهلاك` ("consumption"), `"Leave"` -> Arabic `ارحل` ("go away") for HR leave, `"Absent"` -> Arabic `الممتنعون` ("abstainers") / French `Sans objet`.
- Sentences split by React interpolation (`Total: {n} items`) are translated fragment by fragment, so word order and agreement cannot be right; plural handling is `article(s)` / a single Arabic form (`5 عنصر`).
- React and the translator both own the same text nodes (WeakMap "memory" of source vs applied, `Helpers.ts:183-198`), and every dictionary also indexes its own French/Arabic output to translate back.
User impact: mixed-language screens, wrong words in an accounting product, regressions with every copy change. Fix: adopt one keyed, ICU-capable API (the existing typed `t()` is the natural base; add interpolation/plurals), migrate module by module with a codemod that uses the existing dictionaries as the seed, keep the DOM translator only as a shrinking fallback and delete it at the end. Effort: XL.

### F-02 — Business data is translated: master data and free text are rewritten in tables, pickers and headings (critical)
The documented contract says master data must never be translated (`shared/applicationLanguageContract.ts:19-34`, docs/i18n). In practice protection is opt-in by attribute and is used almost only in retail/POS: `data-business-value` 11 uses, `data-no-translate` 58, the others 1-2 each — across ~2,340 TSX files. ERP, Factory and Properties have none.
Reproduced with the real runtime (`narr.mts`, `approvedShort.mts`); all of these are "approved", i.e. rewritten even inside a `<td>`:
- Account/ledger names: `Cash Sales` -> `المبيعات النقدية`, `Opening balance` -> `الرصيد الافتتاحي`, `Bank` -> `البنك`, `Purchase`, `Journal`, `Receipt` -> `قبض`.
- Grades / product words: `Grade A` -> `الرتبة ألف` ("rank Alif"), `Wipers` -> `المماسح`, `Waste` -> `النفايات`.
- Free-text narration: `Container MSKU1234567 arrived at port` -> `الحاوية MSKU1234567 arrived at port` (half translated by a `Container ${x}` template); `Invoice INV-001` -> `فاتورةINV-001` (space lost); `Customer: Ahmed` -> `Client : Ahmed`.
- Boolean cell `No` -> French `Numéro`.
- In pickers (`[role=option]` is "eligible", so all 27 dictionaries apply): an account named `Cash` -> `نقدي`, `Sales` -> `المبيعات`, `Transport`, `Pending`.
756 single-word and 3,185 two-word exact entries are in "approved" dictionaries. User impact: the name on screen differs from the stored name (search, reconciliation, screenshots sent to accountants, printed-from-screen reports); two different accounts can display the same translated name. Fix (short term): make cells/options opt-in instead of opt-out — remove the "approved overrides td/option" rule (`Helpers.ts:207`) and drop `[role=option]` from the eligible list unless `data-i18n-ui`; drop catch-all templates (F-05). Effort: S for the guard, M to re-tag UI-owned cells (status badges) with `data-i18n-ui`.

### F-03 — 44% of the dictionary is unreviewed machine translation; Arabic is frequently wrong or absurd (critical for Arabic, high for French)
`client/src/i18n/data/phase3RemainingTranslations.json#completionInventory`: 8,326 entries, self-described as "generated", English keys are raw source fragments. It supplies 29.8% of all covered occurrences. A random sample of 70 entries that are in use today (seeded; `sample.mts`): about 38/70 Arabic (~54%) and about 18/70 French (~26%) are wrong, untranslated or broken. Concrete entries (all live):
- `Sync Failed` -> ar `الحلقة الخامسة` ("Episode Five").
- `Has outstanding advance` -> fr `A fait des progrès remarquables` ("has made remarkable progress").
- `Confirm Payment` -> ar `التعويض` ("compensation"); `Customer Print Logo` -> ar `طابعة العملاء` ("customers' printer").
- `...arrow keys + spacebar...` -> ar `الحبار الفضائي` ("space squid").
- `Return bale to stock` -> ar `عودوا إلى الأسهم` ("go back to the shares"); `Start New Loading` -> ar `ابدؤوا بالعرض الجديد` ("start the new show"); `Loading alerts...` -> ar `تنبيهات الشحن` ("shipping alerts").
- `Change Linked Bale Product` -> fr `Changement de produit de balai lié` ("broom"); `Scan Bale` -> fr `Balise de balayage`; `Bale` has a variant fr `chauve` ("bald") and ar `الأعمدة` ("columns").
- `fields cleared to zero` -> fr `champs dédouanés à zéro` ("customs-cleared"), ar `المواقع التي تم تطهيرها`.
- `Failed to sign out sessions` -> fr `Échec de la signature des sessions`.
- Broken placeholders/spacing: `Imported ${data.count} barcodes` -> ar `المستوردة{{0}}Barcodes`, fr `Importé{{0}}codes barres`; `"${loadName}" added to Expected to Load.` -> ar `"{{0}}أضف إلى المتوقع إلى لود` (quote dropped, "Load" transliterated).
- Corpus artefacts: Arabic values starting with `:: `; UN-style vocabulary (`الممتنعون`, `الرتبة ألف`).
- Untranslated Arabic: `Ledger`, `Ledger Assets`, `Enter`, `Sent`, `Rename Proforma`, `Avg Rate Column`, `Void`, `Shift`, `Present`.
By contrast the hand-written dictionaries (sharedInterface, retail*, backendMessagesPhase7, mainCatchUp, wave8, additions; sample of 76) read as competent, consistent professional translation — I found no errors of that kind in the sample. Fix: have a native Arabic and a French reviewer re-do the generated inventory, starting with the 4,020 strings that are actually used (order by occurrence), and delete the ~3,165 inventory entries that no longer match any source literal. Effort: L.

### F-04 — Terminology is inconsistent; 321 English strings have conflicting translations and file order decides the winner (high)
`health.mts`: 542 English strings are defined more than once, 270 with different Arabic, 208 with different French. Which one a user sees depends on the hard-coded order in `Helpers.ts:144-172` and on whether the element is "eligible". Examples:
- `Voucher`: ar `سند / السند / قيد / القسائم` (coupons), fr `Pièce / Écriture / Pièce comptable / bons`.
- `Receipt`: ar `الإيصال / قبض / إيصال قبض`, fr `Reçu / Encaissement`.
- `Credit Note`: ar `إشعار دائن / ملاحظة` (the runtime winner is `ملاحظة`, "note"), fr `Avoir / Note de crédit`.
- `Draft`: ar `مسودة / مشاريع` ("projects"), fr `Brouillon / Projets`.
- `Loading` ar `التحميل / القروض` ("loans"); `Dispatch` ar `التحميل` (same word as Loading).
- `Agent` ar `الوكيل / العملاء` ("customers"); `Trial Balance` fr `Balance générale / Balance de vérification`; `Daybook` fr `Journal` — identical to `Journal`.
- `Proforma` ar `بروفرما / الفاتورة الأولية / بروموزا`.
Fix: one glossary (about 150 domain terms) owned by the business, a lint that rejects a second translation of a glossary term, de-duplicate to a single entry per string. Effort: M.

### F-05 — Catch-all regex templates and no value/label separation (high)
`reportsExportsPhase6Translations.ts:46-63` and `propertiesRentalsPhase5Translations.ts` compile every `${...}` to `(.*?)` with no minimum static text (only phase 7 and phase 3 have a guard). Entries such as `"${row.name} (${row.account_type})"` and `"${unit.locationGroup}/${unit.unitNumber}"` therefore match any text containing ` (...)` or `/` and mark it "approved": `Mary Phiri (Tenant)`, `Mixed Rags (Grade B)`, `T-Shirts/Polo`, `04/11/2026` all match. Today they return the text unchanged, but they (a) run for every such cell, (b) pre-empt later dictionaries, (c) inflate the project's own coverage figures. Phase 7 contains `"${message}\n${stack}"` and `"${containerNumber} ${supplier?.legalName || \"Unknown\"}"`. Open-ended prefixes (`Container ${x}`, `Invoice${x}`, `${x} created successfully`) partially translate user text (see F-02) and produce `Sale créé(e) avec succès` / `تم إنشاء Sale بنجاح` because captures are not translated. Fix: delete templates with fewer than ~2 static words; never apply templates inside cells. Effort: S.

### F-06 — Runtime cost of the DOM translator on large tables (medium/high)
Every text node, including every table cell, runs 19 "approved" predicates before the cell exclusion is applied (`Helpers.ts:204-207`), several of which scan hundreds of compiled regexes linearly (phase 3: 906 templates; phase 7: 162 x 3 languages). Measured in Node on this machine (`bench.mts`): 0.077 ms per non-matching cell string for the approval check and 0.112 ms for a full lookup, i.e. about 1.5-2.2 s of main-thread time for 20,000 cells (2,000 rows x 10 columns), on a server-class CPU; factory tablets and phones will be several times slower. It re-runs for nodes that React replaces (observer has `characterData` + `subtree`). English users pay nothing. Fix: check the soft exclusion before the approval scan, index templates by first static token, cache results by string in a Map. Effort: S.

### F-07 — RTL is solved at the shell but not in page content (high)
Good: `dir`/`lang` on `html` and `body`; `client/src/styles/rtl-hardening-direction.css` (292 lines) flips sidebar, sheets, dialog close button, sub-menu chevrons, forces LTR isolation for `.tabular-nums`, number/date/email inputs and `[data-*-value]`.
Not solved: 99.2% of directional utilities are physical (table above). 1,293 icon-plus-`mr-2`/`ml-2` patterns put the gap on the wrong side of the icon in Arabic; 410 `border-l/r` accents, 249 `left-/right-` absolute positions (badges, search icons inside inputs) and `pl-/pr-` input padding stay on the LTR side; 241 directional chevrons/arrows with 8 mirrored (back buttons and "next" arrows point the wrong way; breadcrumbs); 245 `→` glyphs in strings. No Radix `DirectionProvider` (0 uses), so Radix keyboard navigation and slider/tab direction stay LTR. `html[dir=rtl] td {text-align:start}` overrides `text-right` on cells unless `.tabular-nums` is present, so numeric columns without `tabular-nums` lose end alignment. Bidi data hooks (`data-money-value`, `data-date-value`, `data-customer-name` ...) are defined in the CSS but a grep for them in TSX returned no uses; `.tabular-nums` (1,153 uses) is what actually isolates numbers. Charts: 9 recharts files, 1 with any direction handling. Toast viewport is pinned `sm:right-0` with `pr-8` and `slide-out-to-right` (`client/src/components/ui/toast.tsx:17,26`), not mirrored (unverified visually). Fix: codemod `ml->ms`, `mr->me`, `pl->ps`, `pr->pe`, `left->start`, `right->end`, `text-left->text-start`, `text-right->text-end`, `border-l->border-s` (Tailwind v4 supports all), add `rtl:rotate-180` to directional icons through one `<DirIcon>` wrapper, wrap the app in Radix `DirectionProvider`. Effort: M (mostly mechanical) + visual QA.

### F-08 — Organization debt: 83 files named after delivery phases, six copies of the same template engine (medium)
Files are named `sharedUiPhase3`, `supplierPartnerPhase4`, `propertiesRentalsPhase5`, `reportsExportsPhase6`, `backendMessagesPhase7`, `wave8Release`, `mainCatchUp`, `finalCloseout`, `retailWave1/2/3`. Priority between them is a hand-maintained array. The compile-template code is copy-pasted in at least phase 4, 5, 6, 7 files with small differences (only some have the safety guard — F-05). Dictionaries contain developer-facing strings (`initiateWithRetry: unexpected exit`, `Need at least 1 user in DB`) and code fragments as keys (`"${unresolved.map((l: {...}) => ...)}"`, with a "TypedCallbackAuditCompatibility" constant kept only so an audit fingerprint matches, `backendMessagesPhase7Translations.ts:8-15`). About 3,165 of 8,326 generated entries and 92% of the 861 backend entries do not match any current client literal (the backend ones are expected to match server text). Keys are type-safe only for mechanism 1 (608 keys) and some mechanism-2 modules. Fix: one catalog per domain (accounting, factory, retail, properties, shared), one engine. Effort: L (comes with F-01).

### F-09 — Tests gate the count of untranslated literals, not the correctness of translations (medium)
`vitest.config.i18n-contracts.ts` runs 2 files and `vitest.config.i18n-release.ts` 3 (`tests/i18n-release-gate.test.ts`, `tests/rtl-responsive-accessibility.test.ts`, `tests/final-release-gate.test.ts`). The release gate (151 lines) asserts: the language list, that a ratchet baseline file has `maxActionable <= 2520` and 14 modules, that the ratchet script fails when a number grows, and that the CI workflow YAML contains two commands. It does not render anything in Arabic or French, does not check placeholder parity, duplicates/conflicts, identity translations, or glossary consistency (87 placeholder mismatches, 951 untranslated Arabic entries and 321 conflicts all pass). The repo's own audit currently fails on main (3,079 actionable vs 2,520; properties-rentals 87->338, backend-messages 82->240, container-purchasing 190->291). More important: 25,419 of its 26,583 "reviewed exclusions" are not reviewed at all — a literal is excluded as `compatibility-covered` whenever its English text exists in any dictionary file (`scripts/audit-i18n.mjs:281-283`), whether or not the Arabic/French is correct, identical to English (951 entries), or reachable in that DOM context. Its regex extractor also misses ternary strings in JSX, component props such as `label=`/`description=`, and multi-line text, which is why it reports 10% untranslated where the AST + runtime measurement gives ~37%. The RTL contract test (`tests/rtl-responsive-accessibility.test.ts`, 9 cases) checks the shell CSS rules (html/body sync, LTR isolation of codes, sheet/sidebar mirroring, skip link); it does not look at page content, physical utilities or icons. Dictionary-level tests exist outside these two configs (`tests/phase3-translation-completion.test.ts`: non-empty, slot counts; `tests/phase7-backend-messages-translations.test.ts`), but they assert self-consistency of the data, not that the result is correct or that English input is left intact. Fix: add dictionary lint tests (placeholder parity, no ar==en for wordy strings, no duplicate keys with different values, glossary), and a small rendered smoke test per shell in ar/fr. Effort: S-M.

### F-10 — Numbers, dates, currency and plurals ignore the chosen language (high)
No formatting call receives the application language (0 found). 237 client calls hardcode `en-US`/`en-CA`/`en-GB`; about 500 pass nothing, so the *browser* locale decides: the same Arabic-language account shows Western digits on one PC and Arabic-Indic digits and a different decimal separator on another, and a French user sees `1,234.56` or `1 234,56` depending on the device, next to hardcoded `en-US` values on the same page. `client/src/lib/formatNumber.ts:36` (`new Intl.NumberFormat(undefined, ...)`) is the shared helper and has the same behaviour. There is no stated digit policy for Arabic (`numberingSystem` never set). Dates: a per-user format setting exists (2 options, used by 76 files) but 185 `toLocaleDateString` calls and 89 date-fns files bypass it; `date-fns/locale` is never imported, so month and day names are always English (`12 Nov 2026` inside an Arabic screen). Plurals: 0 `Intl.PluralRules`; 307 English-only ternaries and 369 `(s)` strings; Arabic needs six plural forms and gets one (`5 عنصر`, `لديك 3 رسالة غير مقروءة`). Currency: 42 hardcoded `currency: "USD"` and 40 `$` prefixes in a multi-currency (USD/ZMW/EUR/CFA) product (a currency catalog exists: `shared/currencyCatalog`). User impact: inconsistent numbers on financial screens, which users read as errors; misread dates (MM/DD vs DD/MM). Fix: one `useFormatters()` (number, money, date, relative, plural) driven by language + user date setting + an explicit `nu-latn` policy; lint-ban raw `toLocale*`/`Intl.*`/`toFixed` in UI code. Effort: M.

### F-11 — The server speaks only English; browser text-matching hides it, but everything outside the browser stays English (high)
The server returns ~5,000 English `message`/`error` literals and never localizes (1 file knows the user language; `server/i18n` is 7 KB of English constants). The browser then re-translates what it is shown by exact text or regex (`backendMessagesPhase7Translations.json`, 861 entries, plus the generated inventory): 87.5% of response literals have a match, 51.6% of thrown errors. Consequences: (a) any server wording change silently returns the UI to English; (b) dynamic messages depend on regexes built from *server source expressions* (`"Container ${oldC.container_number} is not currently designated..."`), and one entry exists only to keep an audit fingerprint stable; (c) most-seen untranslated errors: `Proforma not found` x28, `Factory company required` x26, `Invalid location ID` x23, `Admin or Owner required` x22; (d) WhatsApp messages, e-mails and push notification bodies are composed in English (34 sender files, 1 language-aware; 132 notification title/body literals). The repo's own audit sees only 1,389 backend candidates against ~5,000 response literals.
Documents: Arabic output is done properly where it exists — Amiri font, `arabic-reshaper` + `bidi-js`, mirrored column order (`server/lib/renderAccountStatementPdf.ts:40-104`), `rightToLeft` sheet view in the canonical invoice workbook, and a separate en/ar/fr label table for factory invoices/loading lists (`server/services/factoryDocumentLanguage.ts`, a sixth label system). But that is 8 of 21 pdfkit generators and 1 of 69 Excel exporters; the 4 client-side jsPDF exports have no Arabic font (Arabic names will not render), and the 7 Puppeteer HTML->PDF paths set no `dir`/`lang`. Fix: return `{code, params}` from the API (990 coded errors already exist) and translate by code; pass the recipient's language to document/notification builders; one shared PDF text helper for all generators. Effort: L.
### F-13 — The regex templates corrupt text and leak source code into the UI (critical)
Found by diffing runtime output against input for every source literal (`mangle.mts`):
- `data/phase3RemainingTranslations.json` contains `{"en":"${formatNumber(quantity, 0)} ${stockItem.uom} of ${stockItem.name}","ar":"{{0}} {{1}}of of{{2}}","fr":"{{0}} {{1}}des{{2}}"}`. Its static text is just a space and ` of `, so it matches any sentence containing "of". In Arabic mode `Additional point of sale tools` (`client/src/app/PosSidebar.tsx:94`) becomes `Additional pointof ofsale tools`; `...without losing the rest of the dashboard.` (`pages/Dashboard.tsx:72`) becomes `...the restof ofthe dashboard.`; in French `all of them` becomes `alldesthem`. 165 distinct source strings are altered this way in Arabic mode.
- Truncated source fragments stored as translations are shown to users: a toast built from `` `${res.imported} barcodes added${...}` `` (`pages/ImportStockItemsUseBarcodesTabState.ts:121`) is replaced by the literal text `${res.imported} barcodes added${res.skipped ?`; `Sales report export failed: 500` becomes `فشل تصدير تقرير المبيعات: ${response.status}`. 59 generated entries have raw `${...}` in ar/fr.
- Open-ended suffix templates swallow sentences: `"${...} saved"` -> ar `{{0}}انقذ` ("rescue!") turns `Category target allocation saved` into `Category target allocationانقذ`; `"${n} items${...}"` truncates `...restores its sold items to the original stock location` to `...restores its sold عنصر`; `Application data could not be loaded` -> `Application data could not be محمّل`; `Bulk delete failed` -> `فشل Bulk delete`. 280 distinct strings come out half-translated.
- Machine translation of code-like keys: `http_${res.status}` -> ar `http://www.{{0}}`; `Col ${n}` -> fr `Conseiller{{0}}` ("advisor"); `Hapag: ${err}` -> fr `Hépag :{{0}}`; `auth_${res.status}` -> ar `وقتها{{0}}`; `GIT Tracking` -> `GIT Track`; `Configure a dedicated...` -> `Conigure a dedicated...`.
User impact: visibly broken English and raw code on Arabic/French screens, including the POS sidebar and the dashboard. Fix now: delete every template whose static text is under ~10 letters or 2 words, delete entries where ar/fr contain `${`, and add a test that runs the runtime over all extracted source literals and fails when the output is changed but contains no target-language letters (the scripts in the scratchpad do exactly this). Effort: S.

### F-14 — Data-level translation is designed for one module only (medium)
Good: Factory bale products and categories have explicit `nameAr`/`nameFr`/`descriptionAr` columns (`shared/factoryBilingualContract.ts`, `shared/schema/factoryTrilingualCatalogTables.ts`), an import workbook, an editor, and document labels in three languages. Everything else — chart of accounts, voucher types, statuses, payment methods, POS/retail/properties master data — has no multilingual field, so seeded system names are English and are either shown raw or, worse, rewritten by the DOM translator when they happen to match a dictionary entry (F-02). Fix: translate system-owned enums by code (F-12) and leave user-entered names alone. Effort: M.

### F-12 — Status/enum labels rendered raw — partly verified
143 JSX expressions render `{x.status}` / `{x.type}` / `{x.paymentMethod}`-style fields directly (AST count, `rawstatus.json`). They are translated only if the DB value happens to equal a dictionary entry and sits in an eligible/approved context; snake_case values (`in_progress`) never match. Fix: one `statusLabel(domain, value, lang)` map. Effort: M.

---

## (d) What is genuinely good
- A clear language contract (`shared/applicationLanguageContract.ts`), per-user server persistence + localStorage + cookie + cross-tab sync, `<html lang/dir>` kept current, an aria-live announcement on language change.
- The key catalog (608 keys) has perfect en/ar/fr parity and typed keys; fr/ar catalogs are lazy-loaded; English users never load the 2.29 MB translator chunk.
- The later hand-written dictionaries (retail, sack workflow, intercompany, backend messages, catch-up waves) are high-quality, idiomatic Arabic and French with correct accounting vocabulary (`contrepassation`, `date d'arrêté`, `سند`, `كشف الحساب`).
- The team clearly understands the bidi problem: LTR isolation for numbers, codes, dates and inputs in RTL is thought through in CSS; sheets/sidebars/dialogs flip.
- There is a CI ratchet for untranslated literals with per-module baselines and a base-relative PR check — the right kind of gate, even though it measures the wrong thing (F-09).
- No HTML in translations, no empty values.

## (e) Score: 34 / 100
| Area | Weight | Score | Why |
|---|---:|---:|---|
| Architecture | 20 | 4 | Post-render DOM rewriting keyed on English text; 5 mechanisms; 27 chained dictionaries; regex templates built from source-code fragments that corrupt text (F-01, F-05, F-13) |
| Coverage | 20 | 11 | ~63% of literal occurrences and ~49% of distinct strings really translated; the project's own gate reports ~90% because "in a dictionary" counts as done |
| Quality and consistency | 20 | 7 | Hand-written half is good; machine-generated half (30% of what users see) is about 54% defective in Arabic and 26% in French in a 70-entry sample; 321 conflicting translations; master data gets translated |
| RTL | 15 | 6 | Shell, dialogs, sheets and bidi isolation are handled; 99% of spacing/alignment utilities are physical; 3% of directional icons mirrored |
| Locale formatting | 10 | 2 | No call uses the app language; 237 hardcoded `en-*`; no plural rules; month names always English |
| Server and documents | 15 | 4 | Server is English-only and re-translated by text match in the browser; Arabic PDF done well in 8 of 21 generators; WhatsApp/e-mail English only |

Priorities: (1) F-13 and F-05 template cleanup and F-02 cell/option guard — days, removes the visible breakage; (2) native review of the 4,020 in-use generated strings plus a glossary (F-03, F-04); (3) formatters and RTL codemod (F-10, F-07); (4) migrate to one keyed API with server error codes (F-01, F-11, F-08).

## (f) Worst 40 files by literals with no dictionary entry (file | literals | no entry)
```
pages/poimport/PropertiesCutoverAuditPanel.tsx | 73 | 65
pages/poimport/PropertiesQuickCutoverReview.tsx | 63 | 52
pages/poimport/PropertiesTestCutoverPanel.tsx | 45 | 42
pages/settings/StockTransferOrderApprovalSettings.tsx | 58 | 42
pages/poimport/HistoricalOtwPreviewPanel.tsx | 52 | 37
pages/poimport/PropertiesParentCutoverPreviewPanel.tsx | 39 | 37
pages/factory/ContinuousPressingScanner.tsx | 37 | 36
pages/settings/ChristmasModeSettingsCard.tsx | 37 | 33
pages/stock-transfer-order/StockTransferOrderWaDeliveryReconciliation.tsx | 37 | 33
pages/AccountMigration.tsx | 43 | 32
pages/factory/productiontargets/ProductionBonusWeeklyPreviewTable.tsx | 43 | 31
pages/retail/RetailSupplierImportPreview.tsx | 41 | 31
pages/factory/FactoryDispatchOrderFinancialReview.tsx | 41 | 30
pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanel.tsx | 39 | 27
pages/intercompany/IntercompanyLifecycle.tsx | 42 | 27
pages/stock-transfer-order/StockTransferOrderApprovalRequestPanel.tsx | 33 | 27
pages/DeletedItemsCardSection.tsx | 30 | 25
pages/factory/FactoryLoadingDispatchPostingPanel.tsx | 30 | 25
pages/factory/FactoryDispatchCombinedInvoicePanel.tsx | 32 | 24
pages/factory/FactoryLoadingDispatchPoExport.tsx | 31 | 24
pages/factory/productiontargets/ProductionBonusCategoryPreviewPanel.tsx | 44 | 24
pages/poimport/SupplierTransferPreviewPanel.tsx | 24 | 24
pages/factory/production-raw-stock/MixIntegrityAuditResults.tsx | 51 | 23
pages/properties/property-rental/components/PropertiesPaymentsPremium.tsx | 45 | 23
pages/factory/FactoryDispatchOrderDashboard.tsx | 22 | 22
pages/factory/productiontargets/ProductionBonusCategoryEvidencePanel.tsx | 32 | 22
pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel.tsx | 38 | 22
pages/settings/PosTransferApprovalSettingsCard.tsx | 30 | 22
pages/suppliers/CentralizedSupplierHistoryPanel.tsx | 31 | 22
pages/tickets/TicketConversation.tsx | 27 | 22
components/FactoryArabicTranslationActions.tsx | 37 | 21
pages/CompanyDataReset.tsx | 34 | 21
pages/accounts/PropertiesWhatsAppStatement.tsx | 30 | 21
pages/factory/FactoryLoadingDispatchLifecycleDispatchLifecycle.tsx | 27 | 21
pages/factory/FactoryLoadingDispatchReport.tsx | 25 | 21
pages/factory/PressingCorrectionReview.tsx | 29 | 21
components/SpContainerExcelImport.tsx | 28 | 20
pages/BalanceRepair.tsx | 50 | 20
pages/UnifiedAccountingDashboard.tsx | 63 | 20
pages/factory/FactoryLoadingDispatchScannerCardSection.tsx | 25 | 20
```
