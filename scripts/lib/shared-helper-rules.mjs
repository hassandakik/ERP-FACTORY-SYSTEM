/**
 * shared-helper-rules.mjs
 *
 * The rules enforced by scripts/audit-shared-helpers.mjs. Each rule names a
 * pattern people keep re-implementing and the one shared helper to use instead.
 * docs/engineering/shared-helpers.md is the readable version;
 * tests/ci-shared-helpers.node.test.mjs fails when the two disagree or a home
 * no longer exists.
 *
 * Add a rule only when its shared helper already exists.
 *
 *   id           stable name, shown in the failure and in the guide
 *   roots        directories the rule scans
 *   homes        files that hold the shared helper (never reported)
 *   ignore       other files the rule does not apply to
 *   pattern      global regular expression, run on source with comments blanked
 *   names        with FUNCTION_DEFINITION: which function names the rule covers
 *   use          what to write instead
 *   cleanOnTouch true: a changed file must have no match left at all. Only for
 *                rules where the swap cannot change a figure, a date, a company
 *                or a permission. Otherwise only new matches fail.
 */

/** Any function declaration, or constant holding a function. The first or second group is its name. */
const FUNCTION_DEFINITION =
  /\bfunction\s+(\w+)\s*[<(]|\bconst\s+(\w+)\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:<[^>\n]*>\s*)?(?:\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)\s*(?::[^=\n]+)?=>|\w+\s*=>|function\b)/g;

// Today, or a moment counted from now, cut to its UTC day.
const UTC_TODAY =
  /\b(?:new Date\(\s*(?:Date\.now\(\)[^()]*)?\)|now|today|todayDate)\s*\.toISOString\(\)\s*\.(?:slice\(\s*0,\s*10\s*\)|substring\(\s*0,\s*10\s*\)|split\(\s*["'`]T["'`]\s*\))/g;

export const SHARED_HELPER_RULES = [
  {
    id: "session-company",
    roots: ["server"],
    homes: ["server/routes/helpers/resolveActiveCompanyId.ts"],
    ignore: ["server/services/security/activeCompanyPermissionPolicy.ts"],
    pattern:
      /\bfactoryCompanyId\s*(?:\|\||\?\?)\s*[\w.?!]*\bcurrentCompanyId\b|\bcurrentCompanyId\s*(?:\|\||\?\?)\s*[\w.?!]*\bfactoryCompanyId\b/g,
    use: "resolveActiveCompanyId(req) from server/routes/helpers/resolveActiveCompanyId.ts",
  },
  {
    id: "business-date-client",
    roots: ["client/src"],
    homes: ["client/src/lib/queryClientGetAppDate.ts"],
    pattern: UTC_TODAY,
    use: "getAppDate() from client/src/lib/queryClientGetAppDate.ts (the company's date, not the UTC date)",
  },
  {
    id: "business-date-server",
    roots: ["server"],
    homes: ["server/lib/dateUtils.ts"],
    pattern: UTC_TODAY,
    use: "getClientDate(req), companyBusinessDate(companyId) or businessToday() from server/lib/dateUtils.ts",
  },
  {
    id: "money-helper",
    roots: ["server"],
    homes: ["server/lib/money.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:money|roundMoney|round2|roundCents|toCents|moneyString|toMoney|sumMoney)$/,
    use: "toMoney, sumMoney, roundCents or moneyString from server/lib/money.ts",
  },
  {
    id: "error-reply",
    roots: ["server/routes"],
    homes: ["server/lib/httpHandlers.ts"],
    pattern: /\.status\(\s*500\s*\)\s*\.(?:json|send)\(/g,
    use: "sendHttpError(res, error) from server/lib/httpHandlers.ts",
  },
  {
    id: "error-responder",
    roots: ["server/routes"],
    homes: ["server/lib/httpHandlers.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:sendError|errorResponse|sendFailure|respondError|sendRouteError|respondKnownError)$/,
    use: "HttpError (server/lib/httpError.ts) with sendHttpError, or knownErrorReply from server/lib/knownErrorReply.ts when replies carry a code",
  },
  {
    id: "clear-refusal",
    roots: ["server/routes"],
    homes: ["server/lib/httpError.ts"],
    pattern: /\bthrow\s+(?:new\s+)?Error\(/g,
    use: "HttpError (server/lib/httpError.ts) with a status, and HttpError.about(...) to name the bale, container or voucher it is about",
  },
  {
    id: "no-company-reply",
    roots: ["server"],
    homes: ["server/lib/noCompanySelected.ts"],
    pattern: /\.status\(\s*400\s*\)\s*\.json\(\s*\{\s*message:\s*["']No company selected["'],?\s*\}\s*\)/g,
    use: "sendNoCompanySelected(res) from server/lib/noCompanySelected.ts",
  },
  {
    id: "permission-context-reply",
    roots: ["server"],
    homes: ["server/lib/permissionContextReply.ts"],
    pattern:
      /\binstanceof ActiveCompanyPermissionContextError\)\s*\{?\s*(?:return\s+)?(?:void\s+)?res\s*\.status\(\s*\w+\.status\s*\)\s*\.json\(\s*\{[^{}]*\bmessage: \w+\.message\b[^{}]*\}\s*\)/g,
    use: "replyToPermissionContextError(res, error) from server/lib/permissionContextReply.ts",
  },
  {
    id: "sha256",
    roots: ["server"],
    homes: ["server/lib/sha256.ts"],
    // One value, as hex. Several updates, or another output, is a different job.
    pattern:
      /\bcreateHash\(\s*["']sha256["']\s*\)\s*\.update\((?:(?!\.update\()[^;])*?\)\s*\.digest\(\s*["']hex["']\s*\)/g,
    use: "sha256Hex(value) from server/lib/sha256.ts",
  },
  {
    id: "required-value",
    roots: ["server/services", "server/offline"],
    homes: ["server/lib/requiredValue.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:require)?(?:positiveId|positiveInt|positiveInteger|requiredText|PositiveId|PositiveInteger|RequiredText)$/,
    use: "positiveIdCheck, positiveNumberIdCheck, requiredTextCheck or limitedTextCheck from server/lib/requiredValue.ts",
  },
  {
    id: "route-id",
    roots: ["server/routes", "server/middleware"],
    homes: ["server/lib/parseId.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:positiveId|parseId|parseStrictId|parseOptionalId|parsePositiveId)$/,
    use: "parseId from server/lib/parseId.ts, or validateRequest from server/lib/validateRequest.ts",
  },
  {
    id: "list-pagination",
    roots: ["server"],
    homes: ["server/lib/listPagination.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:parsePagination|parseListPagination|wantsPagination|wantsStructuredPagination)$/,
    use: "parseListPagination from server/lib/listPagination.ts",
  },
  {
    id: "escape-html",
    roots: ["client/src", "server", "shared"],
    homes: ["shared/escapeHtml.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:escapeHtml|escapeHTML|htmlEscape)$/,
    use: "escapeHtml from shared/escapeHtml.ts",
    cleanOnTouch: true,
  },
  {
    id: "is-record",
    roots: ["client/src", "server", "shared"],
    homes: ["shared/typeGuards.ts"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:isRecord|isPlainRecord)$/,
    use: "isRecord from shared/typeGuards.ts",
  },
  {
    id: "display-format",
    roots: ["client/src"],
    homes: [
      "client/src/lib/format/numbers.ts",
      "client/src/lib/format/money.ts",
      "client/src/lib/format/dates.ts",
    ],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:formatNumber|formatMoney|formatCurrency|formatQty|formatQuantity|formatKg|formatDate|fmt|fmtNum|fmtKg|fmtDate|fmtMoney|fmtUsd)$/,
    use: "client/src/lib/format (formatNumber, formatFixed, formatQuantity, formatKg, formatMoney, formatDate); US dollars: formatUsd or formatUsdOrZero from client/src/lib/moneyDisplay.ts",
  },
  {
    id: "file-dates",
    roots: ["server"],
    homes: ["server/lib/fileDates.ts"],
    pattern: /\.toLocaleDateString\(/g,
    use: "loadFileDates(req.session.userId) from server/lib/fileDates.ts",
  },
  {
    id: "typing-delay",
    roots: ["client/src"],
    homes: ["client/src/hooks/use-debounce.ts"],
    pattern: /\bsetTimeout\(\s*\(\)\s*=>\s*(?:\{\s*)?set(?:\w*Debounced\w*|\w*Search\w*|\w*Query)\(/g,
    use: "useDebounce(value, ms), or useDebouncedState(value, ms) to also clear at once, from client/src/hooks/use-debounce.ts",
  },
  {
    id: "page-split",
    roots: ["client/src"],
    homes: ["client/src/hooks/use-client-table-pagination.ts"],
    pattern: /\.slice\(\s*\(?\s*\w*[pP]age\w*(?:\s*-\s*1\s*\))?\s*\*/g,
    use: "useClientTablePagination(total, pageSize) from client/src/hooks/use-client-table-pagination.ts",
  },
  {
    id: "stat-card",
    roots: ["client/src"],
    homes: ["client/src/components/StatCard.tsx"],
    pattern: FUNCTION_DEFINITION,
    names: /^(?:\w*(?:StatCard|KpiCard|KPICard|MetricCard|StatTile)|SummaryCard)$/,
    use: "StatCard from client/src/components/StatCard.tsx",
  },
  {
    id: "save-error-toast",
    roots: ["client/src"],
    homes: ["client/src/lib/saveErrorToast.ts"],
    // The failure message of a save that shows the server's reason and nothing else.
    pattern:
      /\bonError:\s*\(\s*(\w+)[^()]*\)\s*=>\s*(?:\{\s*(?:if\s*\([^\n;{}]*andledGlobally[^\n;{}]*\)\s*(?:\{\s*)?return;\s*(?:\}\s*)?)?)?toast\(\{\s*(?:variant:\s*"destructive",\s*)?title:[^\n]*?,\s*description:\s*\1\.message\s*,?\s*(?:variant:\s*"destructive"\s*,?\s*)?\}\)/g,
    use: "useSaveAction({ mutationFn, invalidate, success, errorTitle }) from client/src/hooks/use-save-action.ts; for a failure outside a save, saveErrorToast(toast, { title }) from client/src/lib/saveErrorToast.ts",
  },
  {
    id: "save-action",
    roots: ["client/src"],
    homes: ["client/src/hooks/use-save-action.ts", "client/src/lib/saveErrorToast.ts"],
    // A save whose failure is only the message. One that also undoes an early change has more in its onError.
    pattern: /\bonError:\s*saveErrorToast\(/g,
    use: "useSaveAction({ mutationFn, invalidate, success, onSaved, errorTitle }) from client/src/hooks/use-save-action.ts",
  },
  {
    id: "content-disposition",
    roots: ["server"],
    homes: ["server/lib/contentDisposition.ts"],
    // A download header written by hand. A name with Arabic letters makes the reply fail.
    pattern: /["'`](?:attachment|inline|\$\{\w+\});\s*filename\s*=/g,
    use: "contentDisposition(fileName) from server/lib/contentDisposition.ts",
  },
  {
    id: "excel-bytes",
    roots: ["server"],
    homes: ["server/lib/exportWorker/workbookWorker.ts"],
    // Writes the file on the main thread, where a large one holds up every other request.
    pattern: /\.xlsx\.writeBuffer\(/g,
    use: "sendWorkbook(res, workbook, fileName) from server/excelHelper.ts, or writeWorkbookBuffer(workbook) from server/lib/exportWorker/workbookWorker.ts",
  },
  {
    id: "excel-fill",
    roots: ["server"],
    homes: ["server/lib/excelSheet.ts"],
    pattern: /\bpattern:\s*["']solid["']/g,
    use: "solidFill(argb) from server/lib/excelSheet.ts, which also has companyLogoImage and fitColumns",
  },
  {
    id: "business-day",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/pressingTimeZone.ts"],
    // "Today" worked out in one typed place, whichever company is asking.
    pattern: /timeZone:\s*["'](?:Asia|Africa|Europe)\/|AT TIME ZONE\s+'(?:Asia|Africa|Europe)\/|getCompanyBusinessDate\(\s*["']/g,
    use: "companyBusinessDate(companyId) from server/services/accounting/companyBusinessDate.ts; for the pressing hall, pressingToday() from shared/pressingTimeZone.ts",
  },
  {
    id: "containers-on-the-way",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/factoryContainersOnTheWay.ts"],
    pattern: /\[\s*["']PENDING["'],\s*["']IN_TRANSIT["'],\s*["']ARRIVED["']\s*(?:,\s*["']RECEIVED["']\s*)?\]/g,
    use: "FACTORY_CONTAINERS_ON_THE_WAY from shared/factoryContainersOnTheWay.ts",
  },
  {
    id: "document-heading",
    roots: ["server"],
    homes: ["server/services/companyDocumentIdentity.ts"],
    // A document made for one company, headed with a typed name.
    pattern: /["'`]DAKZO SYSTEMS["'`]/g,
    use: "loadCompanyDocumentIdentity(companyId) from server/services/companyDocumentIdentity.ts, which gives the heading, logo and design the company saved",
  },
  {
    id: "company-number",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/knownCompanies.ts"],
    pattern: /[cC]ompanyId\s*[!=]==\s*[1-9]\d*\b/g,
    use: "companyHasRule(companyId, rule) on the server or hasCompanyRule(company, rule) from shared/companyRules.ts for a rule of some companies, or COMPANY.ZAMBIA from shared/knownCompanies.ts for an agreement of one company",
  },
  {
    id: "role-list",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/roleGroups.ts", "shared/accessControlV2RolePermissions.ts"],
    pattern: /\[\s*"(?:Admin|Owner|Developer|admin|owner|developer)"\s*,[^\]]*\]\.includes\(/g,
    use: 'hasRolePermission(role, "company.privileged") from shared/accessControlV2RolePermissions.ts, or isRoleIn(MANAGEMENT_ROLES, role) from shared/roleGroups.ts',
  },
  {
    id: "button-spinner",
    roots: ["client/src"],
    homes: ["client/src/components/ui/button.tsx"],
    pattern: /isPending\s*(?:\?|&&)\s*\(?\s*<Loader2/g,
    use: '<Button isLoading={save.isPending && t("module.saving")}> from client/src/components/ui/button.tsx',
  },
  {
    id: "currency-symbols",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/currencyCatalog.ts"],
    pattern: /\bUSD:\s*["'`]\$ ?["'`]/g,
    use: "currencySymbol(code), or currencyAmountPrefix(code) straight before an amount, from shared/currencyCatalog.ts",
  },
  {
    id: "avatar-colors",
    roots: ["client/src"],
    homes: ["client/src/lib/avatars.ts"],
    pattern: /\b(?:EMP_)?AVATAR_COLORS\s*=|\bavatarColors\s*=/g,
    use: "avatarColor(name) and initials(name) from client/src/lib/avatars.ts",
  },
  {
    id: "report-colors",
    roots: ["server", "shared", "client/src"],
    homes: ["shared/reportColors.ts", "shared/universal-excel/design.ts"],
    // Files people fill in and send back, and the colours of real bales and labels, keep their own.
    ignore: [
      "server/services/sp-sales-form-v2/constants.ts",
      "server/services/factory/companyLabelColors.ts",
      "shared/priorityScanColors.ts",
    ],
    pattern:
      /["'`]FF[0-9A-Fa-f]{6}["'`]|(?:fillColor|strokeColor|\.fill|\.stroke)\(\s*["'`]#[0-9A-Fa-f]{3,6}["'`]/g,
    use: "XL.brand, XL.danger and the other named colours (PDF.* in a PDF) from shared/reportColors.ts, which follow the company's accent colour",
  },
  {
    id: "company-pdf",
    roots: ["server"],
    homes: ["server/lib/pdfDocument.ts"],
    pattern: /\bnew PDFDocument\(/g,
    use: "createCompanyPdf(companyId, { margin }) from server/services/companyPdf.ts, which gives the PDF the company's name, logo and colour",
  },
  {
    id: "pdf-document",
    roots: ["server"],
    homes: ["server/lib/pdfDocument.ts", "server/lib/companyLogo.ts"],
    // Collecting the file by hand, the logo's path, or a local Arabic shaper.
    pattern: /\b(?:doc|pdf|document)\.on\(\s*["']data["']|\bhmd-logo\.png\b|\.convertArabic\b/g,
    use: "pdfBytes, streamPdf, drawCompanyLogo, registerArabicFont and createArabicLayout from server/lib/pdfDocument.ts",
  },
  {
    id: "pdf-table",
    roots: ["server"],
    homes: ["server/lib/pdfTable.ts"],
    // A table drawn cell by cell: text as wide as one column of a list.
    pattern: /\.text\([^;]{0,200}?\bwidth:\s*\w*(?:[cC]ol|[wW]idth)\w*\[/g,
    use: "createPdfTable(doc, { columns }) from server/lib/pdfTable.ts; it repeats the headings on each page",
  },
  {
    id: "company-lock",
    roots: ["server"],
    homes: ["server/lib/companyLocks.ts"],
    // A company lock taken by its number or text, typed out where it is used.
    pattern:
      /\bpg_advisory_xact_lock(?:_shared)?\(\s*(?:[\d_]+|\$\{\s*(?:[\d_]+|[A-Z][A-Z\d_]*)\s*\}|hashtext\('[^']+'\))(?:::int(?:eger)?)?\s*,|\bpg_advisory_xact_lock(?:_shared)?\(\$1,\s*\$2\)["'`],\s*\[\s*[\d_]+\s*,/g,
    use: "lockCompany(tx, name, companyId) from server/lib/companyLocks.ts; add a new lock to its list",
  },
  {
    id: "print-document",
    roots: ["client/src"],
    homes: ["client/src/lib/printDocument.ts"],
    // A blank pop-up, or printing one. `window.print()` prints the current page and is fine.
    pattern: /\bwindow\.open\(\s*["'`]{2}|(?<!\bwindow)\.print\(\s*\)/g,
    use: "printDocument(html) from client/src/lib/printDocument.ts",
  },
  {
    id: "old-alias",
    roots: ["client/src"],
    homes: ["client/src/hooks/use-debounce.ts", "client/src/components/ConfirmDialog.tsx"],
    pattern: /\bfrom\s+["'][^"']*\/(?:useDebouncedValue|ConfirmationDialog|KPICard)["']/g,
    use: "useDebounce (hooks/use-debounce), ConfirmDialog (components/ConfirmDialog) or StatCard (components/StatCard)",
  },
];

/**
 * Reviewed exceptions: { rule, file, reason, owner, expires: "YYYY-MM-DD" }.
 * One rule and one file each, no wildcards. The owner approves each entry in
 * the PR that adds it, and an expired entry fails the check.
 */
export const SHARED_HELPER_EXCEPTIONS = [];
