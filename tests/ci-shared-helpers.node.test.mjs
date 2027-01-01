import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { auditChanges, exceptionErrors, findMatches } from "../scripts/audit-shared-helpers.mjs";
import { SHARED_HELPER_EXCEPTIONS, SHARED_HELPER_RULES } from "../scripts/lib/shared-helper-rules.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const rule = (id) => SHARED_HELPER_RULES.find((entry) => entry.id === id);
const change = (file, before, after, oldFile = before === null ? null : file) => ({ oldFile, file, before, after });
const audit = (changes, exceptions = []) =>
  auditChanges(changes, SHARED_HELPER_RULES, exceptions).map(({ rule: id, file, reason }) => ({ id, file, reason }));

const MONEY = "function money(value: Decimal): string {\n  return value.toFixed(2);\n}\n";

// One example each rule must catch, and one it must leave alone.
const EXAMPLES = {
  "session-company": [
    "const id = req.session.factoryCompanyId ||\n  req.session.currentCompanyId;",
    "const id = resolveActiveCompanyId(req);",
  ],
  "business-date-client": ["useState(() => new Date().toISOString().slice(0, 10))", "useState(getAppDate())"],
  "business-date-server": ['const day = new Date().toISOString().split("T")[0];', "const day = getClientDate(req);"],
  "money-helper": ["const money = (value: unknown) => new Decimal(String(value));", "const money = z.string();"],
  "clear-refusal": ['throw new Error("Bale not found");', 'throw new HttpError(404, "Bale not found");'],
  "error-reply": ["res.status(500).json({ message });", "sendHttpError(res, error);"],
  "error-responder": ["export function sendError(res: Response, error: unknown) {", "sendError(res, error);"],
  "no-company-reply": [
    'if (!companyId) return res.status(400).json({ message: "No company selected" });',
    "if (!companyId) return sendNoCompanySelected(res);",
  ],
  "permission-context-reply": [
    "if (error instanceof ActiveCompanyPermissionContextError)\n  return res.status(error.status).json({ message: error.message, code: error.code });",
    "if (replyToPermissionContextError(res, error)) return;",
  ],
  sha256: ['const hash = createHash("sha256").update(text, "utf8").digest("hex");', "const hash = sha256Hex(text);"],
  "route-id": ["function positiveId(value: unknown): number | null {", "const id = positiveId(req.params.id);"],
  "required-value": [
    "function positiveId(value: unknown, field: string): number {",
    "const positiveId = positiveIdCheck((message) => new SaleError(message));",
  ],
  "list-pagination": ["function parsePagination(req: Request): {", "const page = parseListPagination(req.query);"],
  "escape-html": ["const escapeHtml = (value: string) => value;", 'import { escapeHtml } from "@shared/escapeHtml";'],
  "is-record": ["function isRecord(value: unknown): value is Row {", "if (isRecord(value)) return;"],
  "display-format": ["const fmt = (n: number) => n.toFixed(2);", "const { formatMoney } = useFormatters();"],
  "stat-card": ["export function KpiCard({ label }: Props) {", "return <StatCard title={title} />;"],
  "save-error-toast": [
    'onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),',
    'saveErrorToast(toast, { title: "Print failed" })(error);',
  ],
  "save-action": [
    'const save = useMutation({ mutationFn, onError: saveErrorToast(toast, { title: "Save failed" }) });',
    'const save = useSaveAction({ mutationFn, errorTitle: "Save failed" });',
  ],
  "content-disposition": [
    'res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);',
    'res.setHeader("Content-Disposition", contentDisposition(fileName));',
  ],
  "excel-bytes": ["const bytes = await workbook.xlsx.writeBuffer();", "await sendWorkbook(res, workbook, fileName);"],
  "excel-fill": [
    'cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3864" } };',
    'cell.fill = solidFill("FF1F3864");',
  ],
  "company-number": ["if (companyId === 19) return;", "if (companyId === COMPANY.ZAMBIA) return;"],
  "role-list": ['["Admin", "Owner", "Developer"].includes(role)', 'hasRolePermission(role, "company.privileged")'],
  "button-spinner": [
    '{save.isPending ? <Loader2 className="animate-spin" /> : null}',
    '<Button isLoading={save.isPending && t("panels.saving")}>',
  ],
  "currency-symbols": ['const SYMBOLS = { USD: "$", EUR: "€" };', "currencySymbol(container.currencyCode);"],
  "avatar-colors": ['const AVATAR_COLORS = ["bg-info-soft"];', "avatarColor(worker.fullName);"],
  "report-colors": ['row.fill = solidFill("FF1F3864");', "row.fill = solidFill(XL.brand);"],
  "company-pdf": [
    'const doc = new PDFDocument({ margin: 40, size: "A4" });',
    "const doc = await createCompanyPdf(companyId, { margin: 40 });",
  ],
  "business-day": [
    'new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Beirut" }).format(new Date());',
    "await companyBusinessDate(companyId);",
  ],
  "containers-on-the-way": [
    'const otw = new Set(["PENDING", "IN_TRANSIT", "ARRIVED"]);',
    "FACTORY_CONTAINERS_ON_THE_WAY.has(container.status);",
  ],
  "document-heading": ['sheet.addRow(["DAKZO SYSTEMS"]);', "sheet.addRow([identity.heading]);"],
  "file-dates": [
    'const printed = new Date().toLocaleDateString("en-GB");',
    "const printed = fileDates.day(new Date());",
  ],
  "typing-delay": [
    "const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);",
    "const debouncedSearch = useDebounce(search.trim(), 300);",
  ],
  "page-split": [
    "const shown = rows.slice((currentPage - 1) * 100, currentPage * 100);",
    "const shown = paging.paginate(rows);",
  ],
  "pdf-document": ['doc.on("data", (chunk) => chunks.push(chunk));', "const bytes = pdfBytes(doc);"],
  "pdf-table": [
    'row.forEach((value, i) => doc.text(value, colX[i] + 2, y + 3, { width: colW[i] - 4, align: "left" }));',
    "table.row([worker.name, amount]);",
  ],
  "company-lock": [
    "await tx.execute(sql`SELECT pg_advisory_xact_lock(84023, ${companyId})`);",
    'await lockCompany(tx, "productionBonus", companyId);',
  ],
  "print-document": ["popup.print();", "printDocument(html);"],
  "old-alias": ['import { KPICard } from "@/components/KPICard";', 'import { StatCard } from "@/components/StatCard";'],
};

test("every rule catches its example and leaves the shared helper alone", () => {
  assert.deepEqual(Object.keys(EXAMPLES).sort(), SHARED_HELPER_RULES.map(({ id }) => id).sort());
  for (const [id, [bad, good]] of Object.entries(EXAMPLES)) {
    assert.equal(findMatches(rule(id), bad).length, 1, `${id} should match: ${bad}`);
    assert.equal(findMatches(rule(id), good).length, 0, `${id} should not match: ${good}`);
  }
});

test("no code cuts today to its UTC day outside the date helpers", () => {
  const allowed = [
    // Pinned by the HMD connector audit: change them together with the connector's evidence.
    "server/aiAgentTools.ts",
    "server/aiTools.ts",
    // "Tomorrow" as an upper limit that must be wide enough for every timezone.
    "server/routes/pos/posContainerTrackingRoutes.ts",
  ];
  const found = [];
  for (const id of ["business-date-server", "business-date-client"]) {
    for (const folder of rule(id).roots) {
      for (const name of fs.readdirSync(path.join(root, folder), { recursive: true })) {
        const file = `${folder}/${name}`;
        if (!/\.tsx?$/.test(file) || /\.test\./.test(file) || rule(id).homes.includes(file)) continue;
        if (findMatches(rule(id), fs.readFileSync(path.join(root, file), "utf8")).length > 0) found.push(file);
      }
    }
  }
  assert.deepEqual(found.sort(), allowed);
});

test("a day counted from now, or a moment named today, is caught too", () => {
  for (const code of [
    "new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)",
    'const today = new Date();\nconst day = today.toISOString().split("T")[0];',
  ]) {
    assert.equal(findMatches(rule("business-date-server"), code).length, 1, code);
  }
});

test("a new copy fails in a new file and in an existing one", () => {
  const found = [{ id: "money-helper", file: "server/services/a.ts", reason: "new" }];
  assert.deepEqual(audit([change("server/services/a.ts", null, MONEY)]), found);
  assert.deepEqual(audit([change("server/services/a.ts", "export {};\n", MONEY)]), found);
});

test("existing code, renames and moves to another file pass", () => {
  assert.deepEqual(audit([change("server/services/a.ts", MONEY, `${MONEY}// edited\n`)]), []);
  assert.deepEqual(audit([change("server/services/b.ts", MONEY, MONEY, "server/services/a.ts")]), []);
  const moved = [change("server/services/a.ts", MONEY, ""), change("server/services/b.ts", null, `export ${MONEY}`)];
  assert.deepEqual(audit(moved), []);
});

test("a move does not cover a second copy or a rewritten line", () => {
  const twice = [change("server/services/a.ts", MONEY, MONEY), change("server/services/b.ts", null, MONEY)];
  assert.equal(audit(twice).length, 1);
  const rewritten = MONEY.replace("value: Decimal", "value: number");
  assert.equal(audit([change("server/services/a.ts", MONEY, rewritten)]).length, 1);
});

test("a cleanOnTouch rule requires a changed file to drop its old copy", () => {
  const copy = "function escapeHtml(value: string) {\n  return value;\n}\n";
  const file = "client/src/pages/print.ts";
  assert.deepEqual(audit([change(file, copy, `${copy}export {};\n`)]), [
    { id: "escape-html", file, reason: "touched" },
  ]);
  assert.deepEqual(audit([change(file, copy, copy, "client/src/pages/old.ts")]), []);
});

test("comments, tests and the shared helper itself are not reported", () => {
  assert.deepEqual(audit([change("server/a.ts", null, `// ${MONEY.split("\n")[0]}\n`)]), []);
  assert.deepEqual(audit([change("server/a.test.ts", null, MONEY)]), []);
  assert.deepEqual(audit([change("server/lib/money.ts", null, MONEY)]), []);
  for (const lock of [
    "sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK}, ${id})`",
    "sql`SELECT pg_advisory_xact_lock(hashtext('stock'), ${id})`",
    '"SELECT pg_advisory_xact_lock($1, $2)", [731204, companyId]',
  ]) {
    assert.equal(findMatches(rule("company-lock"), lock).length, 1, lock);
  }
  // A lock on one record, not on a whole company.
  assert.equal(findMatches(rule("company-lock"), "pg_advisory_xact_lock(hashtext(${key}))").length, 0);
  assert.equal(findMatches(rule("print-document"), 'const url = "https://x"; popup.print();').length, 1);
  assert.equal(findMatches(rule("print-document"), 'window.open("", "_blank");').length, 1);
  assert.equal(findMatches(rule("print-document"), "window.print();").length, 0);
});

test("an exception covers one rule in one file and must be complete and current", () => {
  const entry = { rule: "money-helper", file: "server/a.ts", reason: "r", owner: "o", expires: "2027-01-31" };
  const changes = [change("server/a.ts", null, MONEY), change("server/b.ts", null, MONEY)];
  assert.deepEqual(
    audit(changes, [entry]).map(({ file }) => file),
    ["server/b.ts"]
  );
  assert.deepEqual(exceptionErrors([entry], "2027-01-31"), []);
  assert.equal(exceptionErrors([entry], "2027-02-01").length, 1);
  assert.equal(exceptionErrors([{ rule: "nope", file: "server/*" }], "2027-01-01").length, 4);
  assert.deepEqual(exceptionErrors(SHARED_HELPER_EXCEPTIONS, "0000-01-01"), []);
});

test("every shared helper exists and every rule is in the guide", () => {
  const guide = fs.readFileSync(path.join(root, "docs/engineering/shared-helpers.md"), "utf8");
  for (const { id, homes } of SHARED_HELPER_RULES) {
    assert.ok(guide.includes(`\`${id}\``), `Add ${id} to docs/engineering/shared-helpers.md`);
    for (const home of homes) assert.ok(fs.existsSync(path.join(root, home)), `${id}: ${home} does not exist`);
  }
});
