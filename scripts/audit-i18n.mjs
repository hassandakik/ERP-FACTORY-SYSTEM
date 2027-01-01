import fs from "node:fs";
import path from "node:path";
import {
  buildReport,
  createSuggestedBaseline,
  enforceBaseline,
  renderMarkdown,
} from "./i18n-audit-lib.mjs";
import { readRatchet } from "./lib/ratchets.mjs";

const DETECTOR_VERSION = 9;
const compatibilityTranslationFiles = [
  "client/src/i18n/applicationTranslations.ts",
  "client/src/i18n/erpColumnFilterTranslations.ts",
  "client/src/i18n/sharedInterfaceTranslations.ts",
  "client/src/i18n/factoryDispatchTranslations.ts",
  "client/src/i18n/accountingDocumentTranslations.ts",
  "client/src/i18n/data/sharedUiPhase3Translations.json",
  "client/src/i18n/data/phase3RemainingTranslations.json",
  "client/src/i18n/data/supplierPartnerPhase4Translations.json",
  "client/src/i18n/data/propertiesRentalsPhase5Translations.json",
  "client/src/i18n/data/reportsExportsPhase6Translations.json",
  "client/src/i18n/data/backendMessagesPhase7Translations.json",
  // Holds backendMessagesPhase7TypedCallbackAuditCompatibility, a source-level `en:` entry.
  "client/src/i18n/backendMessagesPhase7Translations.ts",
  "client/src/i18n/currentMainSupplierPartnerTranslations.ts",
  "client/src/i18n/remoteSupportPhase4Translations.ts",
  "client/src/i18n/remoteSupportPhase5Translations.ts",
  "client/src/i18n/remoteSupportPhase6Translations.ts",
  "client/src/i18n/factoryProductionPlannerTranslations.ts",
  "client/src/i18n/fixedProductionPlannerTranslations.ts",
  "client/src/i18n/mixBatchCategoryTargetTranslations.ts",
  "client/src/i18n/factoryInsuranceTranslations.ts",
  "client/src/i18n/automaticPriorityPrintingTranslations.ts",
  "client/src/i18n/posItemReplacement.applicationTranslations.ts",
  "client/src/i18n/retailWave1Translations.ts",
  "client/src/i18n/retailWave2Translations.ts",
  "client/src/i18n/retailWave3Translations.ts",
  "client/src/i18n/retailFinancialTranslations.ts",
  "client/src/i18n/retailFashionTranslations.ts",
  "client/src/i18n/data/wave8ReleaseTranslations.json",
  "client/src/i18n/retailSackWorkflowLabels.ts",
  "client/src/i18n/retailSackReportLabels.ts",
  "client/src/i18n/retailSackUiMessages.ts",
  "client/src/i18n/retailSackAccessMessages.ts",
  "client/src/i18n/retailSackFactoryMessages.ts",
  "client/src/i18n/retailSackMovementMessages.ts",
  "client/src/i18n/retailSackReceiptMessages.ts",
  "client/src/i18n/retailSackSalesMessages.ts",
  "client/src/i18n/retailSackSettlementMessages.ts",
  "client/src/i18n/payrollUiTranslations.ts",
  "client/src/i18n/supplierProfitReconciliationTranslations.ts",
  "client/src/i18n/reportBuilderTranslations.ts",
  "client/src/i18n/intercompanyContainerTradingTranslations.ts",
  "client/src/i18n/intercompanyContainerTradingTranslations.backend.ts",
  "client/src/i18n/data/mainCatchUpTranslations.json",
];

const reviewedTechnicalValues = new Set([
  // Two-step sign-in (3.37.0): internal faults in decoding or decrypting a stored
  // authenticator secret. They surface only as a logged 500, never as interface text.
  "Invalid base32 character",
  "TWO_FACTOR_ENCRYPTION_KEY or SESSION_SECRET is required for two-factor sign-in",
  "Unrecognised two-factor secret format",
  // Linked receipt correction and restore (main #3790-#3812): voucher descriptions
  // stored with the posted journal, i.e. ledger data, not interface text.
  '${reverse ? "Compensate" : "Repost"} linked receipt ${input.receiptId}, voucher ${doc.id}',
  "Restore linked receipt ${input.receiptId}, voucher ${doc.id}",
  // Database migration modernization (#3130): operator-only boot diagnostics written to
  // the deployment log when an opt-in verify-only cutover refuses to start. They are never
  // rendered in the application interface, so they are not translatable display text.
  "Scheduled WhatsApp schema verification failed; apply reviewed controlled migration 008 first",
  "${migrations.length} unversioned startup statements have not been mapped to controlled migrations",
  "Legacy startup cutover blocked:",
  // Raw SQL audit: internal refusal codes for invalid ids / map keys before SQL is built.
  // Thrown to callers and logs, never rendered as interface text.
  "EXPORT_COMPANY_INVALID",
  "FACTORY_BILINGUAL_ID_INVALID",
  "HISTORICAL_REPAIR_KIND_INVALID",
  "HISTORICAL_FX_WALLET_DATE_MISMATCH",
  "HISTORICAL_FX_WALLET_COVERAGE_INVALID",
  "HISTORICAL_FX_WALLET_COVERAGE_EMPTY",
  // Unified accounting: machine error codes thrown internally and mapped to translated
  // responses by their routes, the PostgreSQL term FORCE RLS, and the literal phrase an
  // Owner must type to confirm a policy change. None is translatable display text.
  "COMPANY_REQUIRED",
  "DASHBOARD_COMPANY_INVALID",
  "DASHBOARD_DATE_INVALID",
  "DASHBOARD_PERIOD_INVALID",
  "FACTORY_ACCOUNTING_INVALID_COMPANY",
  "FINANCIAL_BASE_CURRENCY_UNSUPPORTED",
  "FINANCIAL_COMPANY_INVALID",
  "FINANCIAL_FUTURE_DATE_INVALID",
  "FINANCIAL_PERIOD_INVALID",
  "HISTORICAL_COMPANY_INVALID",
  "HISTORICAL_DATE_INVALID",
  "HISTORICAL_FUTURE_DATE_REFUSED",
  "HISTORICAL_PERIOD_INVALID",
  "INVENTORY_AUDIT_INVALID_COMPANY",
  "FORCE RLS",
  "POLICY CHANGE",
  // Permissions Control Center API error codes: machine-readable codes returned beside a
  // readable message so clients can branch on them. Never rendered as display text.
  "ACCESS_POLICY_CONSTRAINT",
  "ACCESS_POLICY_SCHEMA_REQUIRED",
  "ACCESS_POLICY_UNAVAILABLE",
  "INVALID_POLICY_INPUT",
  // Scheduled WhatsApp placeholders: an example group chat ID and an IANA timezone
  // identifier. Both are literal technical formats the user must type as-is.
  "120363012345678901@g.us",
  "Asia/Beirut",
  // Detector false positive: `requestJson<ControllerSessionsResponse>(...)` reads as JSX to the
  // scanner, so the generic call's function name surfaces as translatable text. It is an
  // identifier, never rendered.
  "requestJson",
  // Factory production code uses fetchJson as a local typed-request helper; it is never rendered.
  "fetchJson",
  // Retail workspaces use getJson as the same kind of local typed-request helper; it is never rendered.
  "getJson",
  // Cost centers use readCostCenterApi<T>(...) the same way; it is never rendered.
  "readCostCenterApi",
  // State-enum value used by ErpAccessBoundary; never rendered as user-facing copy.
  "error",
  // Prettier can split adjacent translated JSX expressions so the scanner sees closing/opening
  // JSX syntax as an object-property value. This sequence is never rendered as user-facing copy.
  ")}</span>{",
  "seg.isSkip ? (",
  "text-success",
  "text-warning",
  "v.1.9.HMD",
  "useSidebar must be used within a SidebarProvider.",
  "useCarousel must be used within a <Carousel />",
  "useFormField should be used within <FormField>",
  "useFormField should be used within <FormItem>",
  "useTheme must be used within ThemeProvider",
  "useChart must be used within a <ChartContainer />",
  "${landlordUnitNames.get(r.unitId) ??",
  "${unitNameById.get(r.unitId) ??",
  "new Date().toISOString().slice(0, 10) && (",
  "unit${row.unitId}${unit.unitNumber ?",
  // Detector false positive: this is a calculation expression embedded in a
  // customer table cell, not user-facing copy.
  "Math.abs(customer.balance ?? 0)",
  // Detector false positive: the ternary opening of the ErpRoutes route factory, not copy.
  "allowed ? (",
  // Interpolated comparison label: the rendered text is the variable, the colon is punctuation.
  "${labelB}:",
  // AIS stream fallbacks written only to server logs and metrics, never to an API response.
  "subscription refresh failed",
  "AIS update handler failed",
  // Detector false positive: a tie-tolerance comparison in ItemMarketAnalysis, not copy.
  "Math.abs(entry.profit - topProfit)",
  // Scheduler timeout errors: caught by the scheduler and written only to server logs.
  "${label} import timed out after ${SCHEDULER_IMPORT_TIMEOUT_MS}ms",
  "${label} timed out after ${SCHEDULER_PREFLIGHT_TIMEOUT_MS}ms",
  // Green API read-transport socket errors: caught by fetchGreenApiReadOnly, which logs only
  // their code and throws its own (translated) connection message.
  "Request aborted",
  "Connection timed out",
  // Startup schema error code, not copy.
  "SCHEDULED_WHATSAPP_DELIVERY_TRACKING_SCHEMA_UNAVAILABLE",
  // Detector fragment: the scanner cut a voucher-narration template at its ternary.
  "Continuation receipt — container ${container.containerNumber}${supplierName?.trim() ?",
  // Statement handover journal descriptions stored on the ledger (original voucher narration is copied as-is).
  "Opening balance carried from ${d.sourceCompanyName} ${d.original.code}",
  "Opening balance handed over to ${d.destinationCompanyName} ${d.successor.code}",
  "${d.sourceCompanyName} ${original}",
  "Handed over to ${d.destinationCompanyName}: ${original}",
  // Retail transfer voucher descriptions stored on the ledger journal, like the continuation receipt above.
  "Retail transfer #${created.id} dispatched: stock in transit",
  "Retail transfer #${transferId} received at location ${details.toLocationId}",
  // Detector false positive: the JSX condition opening the Retail POS low-stock warning, not copy.
  "line.quantity && (",
  // Detector false positives: JSX conditions in the REF SAC report pager and the Retail
  // label printer (`report.stock.length>PAGE&&<Pager…/>`, `standardPending > totalLabels && (`).
  "PAGE&&",
  "totalLabels && (",
  // Voucher-number prefix joined to a Retail transfer id; the rendered value is a document number.
  "RETAIL-TRANSFER-",
  // Rental posting-period refusal codes thrown inside factoryRentPostingPeriods and mapped by
  // their routes; never rendered as interface text.
  "RENTAL_INVALID_POSTING_PERIOD",
  "RENTAL_FUTURE_POSTING_PERIOD",
  // REF SAC is the product code printed on independent sack labels, identical in every language.
  "REF SAC",
  // Detector false positives: JSX conditions in the FX wallet payment panel and the rental units
  // table, and the `json<Overview>(…)` fetch helper call in the Factory loading-dispatch overview.
  "Number(fxWallet.state.eur) && (",
  "unit.isInternalLeaseProjection) && (",
  "json",
  // Dispatch history paging errors thrown by the cursor/limit parsers; the overview route maps
  // them to DISPATCH_HISTORY_* responses with their own messages, so they are never rendered.
  "HISTORY_CURSOR_INVALID",
  "HISTORY_LIMIT_INVALID",
  // Rental payment refusal codes thrown by the rental posting service, like the posting-period
  // codes above.
  "RENTAL_CONTRACT_BILLING_START_INVALID",
  "RENTAL_PAYMENT_AMOUNT_MUST_BE_POSITIVE",
  "RENTAL_PAYMENT_CASH_ACCOUNT_REQUIRED",
  "RENTAL_PAYMENT_HISTORICAL_VOUCHER_MISSING",
  "RENTAL_PAYMENT_ALLOCATION_INCOMPLETE",
  // Rental accrual and prepaid refusal codes, thrown by the accrual passes and mapped by
  // the rental routes to translated responses, like the posting-period codes above.
  "KITWE_RENT_ACCRUAL_VERIFICATION_SCOPE",
  "KITWE_RENT_ACCRUAL_CONTRACT_SCOPE_CHANGED",
  "RENTAL_ACCRUAL_INVALID_LEDGER_ROWS",
  "RENTAL_ACCRUAL_ALREADY_POSTED_OR_ROW_CHANGED",
  "RENTAL_ACCRUAL_MONTH_STAMP_MISMATCH",
  "RENTAL_PREPAID_INVALID_MONTH_ID",
  "RENTAL_PREPAID_MONTH_CHANGED_OR_HELD",
  "RENTAL_PREPAID_POSTED_PAYMENTS_DO_NOT_MATCH_MONTH",
  // Ticket service refusal codes; registerTicketListRoutes and ticketRoutes map each code to
  // a readable (translated) response, so the code itself is never rendered.
  "TICKET_NOT_FOUND",
  "TICKET_ACCESS_DENIED",
  "TICKET_ACTION_DENIED",
  "TICKET_INVALID_COMMENT",
  "TICKET_INVALID_ATTACHMENT",
  "TICKET_RESOLUTION_REQUIRED",
  "TICKET_REOPEN_REASON_REQUIRED",
  "TICKET_COMPANY_USER_REQUIRED",
  "TICKET_CREATE_DENIED",
  "TICKET_FIELDS_REQUIRED",
  "TICKET_INVALID_VOUCHER",
  "TICKET_VOUCHER_NOT_FOUND",
  // Column type tags ("text" / "number") in table-state definitions; never rendered.
  "text",
  // Phone-number input placeholder showing the literal international format to type.
  "+961XXXXXXXX",
  // The failure message of defined() (shared/defined.ts): a broken internal
  // invariant, reported to developers and logs; a request never reaches it.
  "Expected ${what} to be defined",
  // Startup configuration refusal written to the deployment log only.
  "CSRF_ENFORCE=0 is not allowed in production unless CSRF_ALLOW_WARN_ONLY_IN_PRODUCTION=1 is set.",
  // Intercompany cutover voucher narrations stored on the ledger, like the statement handover
  // descriptions above: the stored narration is business data, not interface text.
  "Historical at-cost OTW",
  "Reverse unreceived intercompany accounting basis/supplier liability, trade",
  "Properties parent credit handover —",
  "Freight account handover:",
  // Stock Summary & Profitability: a movement read twice, evidence that is missing or a scope that
  // changed stops the report. The route logs the code and answers the translated UNEXPECTED_FAILURE.
  "STOCK_CLOSING_DUPLICATE_HISTORICAL",
  "STOCK_CLOSING_DUPLICATE_OPENING",
  "STOCK_CLOSING_SCOPE_CHANGED",
  "STOCK_CLOSING_UNALLOCATED_MOVEMENT",
  "STOCK_COSTING_DAY_OUT_OF_SCOPE",
  "STOCK_INWARDS_COMPANY_NOT_FOUND",
  "STOCK_INWARDS_LOCATION_SCOPE_INVALID",
  "STOCK_INWARDS_PERIOD_INVALID",
  "STOCK_OPENING_COMPANY_NOT_FOUND",
  "STOCK_OPENING_FUTURE_START_DATE",
  "STOCK_OPENING_INVALID_NUMERIC_EVIDENCE",
  "STOCK_OPENING_INVALID_START_DATE",
  "STOCK_OPENING_LOCATION_SCOPE_INVALID",
  "STOCK_PERIOD_DUPLICATE_MOVEMENT",
  "STOCK_REPORT_COMPANY_NOT_FOUND",
  "STOCK_REPORT_DUPLICATE_LINE",
  "STOCK_REPORT_FACTORY_HISTORY_INCOMPLETE",
  "STOCK_REPORT_WRONG_COMPANY_SOURCE",
  // The number of a retail sale, shown as "#123" in every language.
  "#${id}",
]);

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

function writeOutput(file, content) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function decodeCompatibilityValue(quote, rawValue) {
  // Generated translation inventories serialize their English source with
  // JSON.stringify. Decode that one serialization layer before comparing it
  // with scanner findings so escaped newlines, Unicode escapes, and escaped
  // template markers match the actual source value rather than file encoding.
  if (quote === '"') {
    try {
      return JSON.parse(`"${rawValue}"`);
    } catch {
      // Fall through to the legacy quote decoder for hand-authored entries.
    }
  }
  return rawValue.replace(/\\(["'`\\])/g, "$1");
}

function collectJsonEnglishValues(node, values) {
  if (Array.isArray(node)) {
    for (const item of node) collectJsonEnglishValues(item, values);
  } else if (node && typeof node === "object") {
    if (typeof node.en === "string") values.add(node.en.trim());
    else for (const child of Object.values(node)) collectJsonEnglishValues(child, values);
  }
}

function loadCompatibilityCoveredValues() {
  const values = new Set();
  for (const file of compatibilityTranslationFiles) {
    if (!fs.existsSync(file)) continue;
    const source = fs.readFileSync(file, "utf8");
    // Translation data files hold {en, ar, fr} entries as JSON (an array, or an
    // object of named arrays); their English values are covered as stored.
    if (file.endsWith(".json")) {
      collectJsonEnglishValues(JSON.parse(source), values);
      continue;
    }
    for (const match of source.matchAll(/\ben\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/g)) {
      values.add(decodeCompatibilityValue(match[1], match[2]).trim());
    }

    // Wave 2 keeps the English application catalog synchronous while Arabic
    // and French are lazy chunks. The compact English map no longer has an
    // `en:` property per row, so include its JSON-style values explicitly.
    if (file.endsWith("/applicationTranslations.ts")) {
      const catalogMatch = source.match(
        /export const applicationEnglishTranslations = (\{[\s\S]*?\}) as const;/
      );
      if (catalogMatch) {
        for (const match of catalogMatch[1].matchAll(/^\s*"[^"]+"\s*:\s*"((?:\\.|[^"\\])*)"\s*,?$/gm)) {
          values.add(decodeCompatibilityValue('"', match[1]).trim());
        }
      }
    }
  }
  return values;
}

function looksLikeCssClassList(value) {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  const utility = /^(?:!?-?(?:bg|text|border|ring|fill|stroke|font|leading|tracking|p[trblxy]?|m[trblxy]?|w|min-w|max-w|h|min-h|max-h|gap|space-[xy]|rounded|shadow|opacity|z|top|right|bottom|left|inset|grid|col|row|flex|items|justify|content|self|place|overflow|overscroll|whitespace|break|truncate|cursor|select|pointer-events|transition|duration|ease|delay|transform|translate|scale|rotate|skew|origin|animate|object|aspect|columns|divide|outline|decoration|underline|line-clamp|sr-only|hidden|block|inline|absolute|relative|fixed|sticky|grow|shrink|basis|order|visible|invisible)(?:[-:[\]/.%#\w]+)?|(?:hover|focus|active|disabled|checked|data|aria|dark|sm|md|lg|xl|2xl):.+)$/;
  return tokens.every((token) => utility.test(token));
}

function refineFinding(finding, compatibilityCoveredValues) {
  const value = finding.text.trim();
  if (finding.kind === "jsx-text") {
    if (value.includes("\n")) return null;
    if (!/^[A-Za-z][A-Za-z0-9\s,.'!?&/():%+\-–—…*#@]+$/.test(value)) return null;
    if (/\b(?:return|const|let|var|useState|useRef|Promise|forwardRef|interface|type|extends)\b/.test(value)) {
      return null;
    }
  }
  if (reviewedTechnicalValues.has(value)) {
    return { ...finding, status: "excluded", category: "technical-identifier" };
  }
  if (compatibilityCoveredValues.has(value)) {
    return { ...finding, status: "excluded", category: "compatibility-covered" };
  }
  if (looksLikeCssClassList(value)) {
    return { ...finding, status: "excluded", category: "style-token" };
  }
  if (finding.kind === "jsx-expression-text" && /(?:\\t|\\n|\t|\n)/.test(value)) {
    return { ...finding, status: "excluded", category: "sample-data" };
  }
  if (finding.kind === "error-constructor" && /^[a-z][a-z0-9_-]{1,50}$/.test(value)) {
    return { ...finding, status: "excluded", category: "technical-identifier" };
  }
  return finding;
}

function rebuildReport(report, compatibilityCoveredValues) {
  const findings = report.findings.map((finding) => refineFinding(finding, compatibilityCoveredValues)).filter(Boolean);
  const modules = {};
  const excludedCategories = {};
  const filesByActionableCount = {};
  for (const finding of findings) {
    modules[finding.module] ??= { candidates: 0, actionable: 0, excluded: 0 };
    modules[finding.module].candidates += 1;
    modules[finding.module][finding.status] += 1;
    if (finding.status === "excluded") {
      excludedCategories[finding.category] = (excludedCategories[finding.category] ?? 0) + 1;
    } else {
      filesByActionableCount[finding.file] = (filesByActionableCount[finding.file] ?? 0) + 1;
    }
  }
  const actionable = findings.filter((finding) => finding.status === "actionable").length;
  return {
    ...report,
    detectorVersion: DETECTOR_VERSION,
    totals: {
      candidates: findings.length,
      actionable,
      excluded: findings.length - actionable,
      unclassified: 0,
    },
    modules: Object.fromEntries(Object.entries(modules).sort(([left], [right]) => left.localeCompare(right))),
    excludedCategories: Object.fromEntries(
      Object.entries(excludedCategories).sort(([, left], [, right]) => right - left),
    ),
    topActionableFiles: Object.entries(filesByActionableCount)
      .sort(([, left], [, right]) => right - left)
      .slice(0, 50)
      .map(([file, count]) => ({ file, count })),
    findings,
  };
}

// The policy and the reviewed baseline are the i18n-audit-policy and
// i18n-phase14-baseline sections of config/ratchets.json; --policy and
// --baseline point the audit at standalone files instead (fixtures).
const policyPath = argumentValue("--policy");
const baselinePath = argumentValue("--baseline");
const baselineLabel = baselinePath ?? "config/ratchets.json (i18n-phase14-baseline)";
const jsonOutput = argumentValue("--json-out");
const markdownOutput = argumentValue("--markdown-out");
const suggestedBaselineOutput = argumentValue("--suggested-baseline-out");
const noEnforce = process.argv.includes("--no-enforce");

const policy = policyPath ? JSON.parse(fs.readFileSync(policyPath, "utf8")) : readRatchet("i18n-audit-policy");
const baseline = baselinePath
  ? fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
    : null
  : readRatchet("i18n-phase14-baseline");
const compatibilityCoveredValues = loadCompatibilityCoveredValues();
const report = rebuildReport(buildReport(policy), compatibilityCoveredValues);

writeOutput(jsonOutput, `${JSON.stringify(report, null, 2)}\n`);
writeOutput(markdownOutput, renderMarkdown(report, baseline));
if (suggestedBaselineOutput) {
  writeOutput(suggestedBaselineOutput, `${JSON.stringify(createSuggestedBaseline(report), null, 2)}\n`);
}

console.log(
  `I18n audit: ${report.totals.actionable} actionable, ${report.totals.excluded} reviewed exclusions, ${report.totals.candidates} total candidates.`,
);
for (const [module, counts] of Object.entries(report.modules)) {
  console.log(`${module}: ${counts.actionable} actionable / ${counts.excluded} excluded`);
}

if (!noEnforce) {
  if (!baseline) {
    console.error(`Missing reviewed baseline: ${baselineLabel}`);
    process.exit(1);
  }
  const errors = enforceBaseline(report, baseline);
  if (errors.length > 0) {
    for (const error of errors) console.error(`- ${error}`);
    console.error("Run with --no-enforce and review the generated report before updating the baseline.");
    process.exit(1);
  }
}
