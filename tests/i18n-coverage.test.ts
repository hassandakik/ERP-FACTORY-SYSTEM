import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { catalogProblems, sourceProblems } from "../scripts/audit-i18n-coverage.mjs";
import { findInterfaceText } from "../scripts/lib/i18n-interface-text.mjs";
import { untranslatedTexts } from "../scripts/lib/i18n-rendered-text.mjs";
import exceptions from "../scripts/i18n-same-in-translation.json";

const temporaryDirectories: string[] = [];

function directoryWith(files: Record<string, string | Record<string, string>>): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-coverage-"));
  temporaryDirectories.push(directory);
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), typeof content === "string" ? content : JSON.stringify(content));
  }
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

const textsIn = (source: string) => findInterfaceText(source, "Page.tsx").map(({ text }) => text);
const component = (body: string) => `export function Page({ name, busy, t }) { return ${body}; }`;

describe("catalog translations", () => {
  const english = { "a.save": "Save sheet", "a.rows": "{count} rows of {total}", "a.date": "Date" };
  const problems = (ar: Record<string, string>, fr: Record<string, string>, same = { ar: [], fr: ["Date"] }) =>
    catalogProblems(directoryWith({ "a.en.json": english, "a.ar.json": ar, "a.fr.json": fr }), same);
  const arabic = { "a.save": "حفظ الورقة", "a.rows": "{count} صفوف من {total}", "a.date": "التاريخ" };
  const french = { "a.save": "Enregistrer la feuille", "a.rows": "{count} lignes sur {total}", "a.date": "Date" };

  it("accepts complete Arabic and French", () => {
    expect(problems(arabic, french)).toEqual([]);
  });

  it.each([
    ["missing", { "a.save": undefined }, "Arabic is missing"],
    ["empty", { "a.save": " " }, "Arabic is empty"],
    ["still English", { "a.save": "Save sheet" }, "Arabic is still English"],
    ["without a placeholder", { "a.rows": "صفوف {count}" }, "Arabic lost {total}"],
    ["with source code", { "a.save": "حفظ ${name.trim()}" }, "Arabic contains source code"],
  ])("rejects a translation that is %s", (_name, change, message) => {
    const found = problems(JSON.parse(JSON.stringify({ ...arabic, ...change })), french);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(message);
  });

  it("rejects French that repeats English unless the word is listed as the same", () => {
    expect(problems(arabic, french, { ar: [], fr: [] })).toEqual(['a.date: French is still English ("Date")']);
  });
});

describe("English-only text in source", () => {
  it.each([
    ["text between tags", "<p>Save the sheet</p>", "Save the sheet"],
    ["a prop", '<Input placeholder="Search employees" />', "Search employees"],
    ["a condition", '<p>{busy ? "Saving now" : t("a.save")}</p>', "Saving now"],
    ["a list", '<tr>{["Unit cost"].map((label) => <th>{label}</th>)}</tr>', "Unit cost"],
    ["a fallback", '<p>{name ?? "Unknown"}</p>', "Unknown"],
    ["wrapped text", '<p>{t("Live screen")}</p>', "Live screen"],
  ])("finds %s", (_name, body, text) => {
    expect(textsIn(component(body))).toContain(text);
  });

  it("finds column headers in objects and dates with English month names", () => {
    expect(textsIn('export const columns = [{ header: "Unit cost" }];')).toEqual(["Unit cost"]);
    expect(textsIn('import { format } from "date-fns"; export const day = (d) => format(d, "dd MMM yyyy");')).toEqual([
      "English date",
    ]);
    expect(textsIn('export const day = (d) => d.toLocaleDateString("en-GB", { month: "short" });')).toEqual([
      "English date",
    ]);
  });

  it("finds stored codes shown as words, and memos that keep the first language", () => {
    expect(textsIn('export const Cell = ({ row }) => <td>{row.status.replaceAll("_", " ")}</td>;')).toEqual([
      "stored code",
    ]);
    const memo = (dependencies: string) =>
      `export const useLabel = (rows) => useMemo(() => stockText("stock.total"), ${dependencies});`;
    expect(textsIn(memo("[rows]"))).toEqual(["useMemo without t"]);
    expect(textsIn(memo("[rows, t]"))).toEqual([]);
  });

  it("finds hand-made plurals, text in printed HTML and codes given a capital letter", () => {
    expect(textsIn('export const name = (count) => (count === 1 ? "order" : "orders");')).toEqual(["orders"]);
    expect(textsIn("export const html = (date) => `<h2>Bulk Bonus</h2><p>${date}</p>`;")).toEqual(["Bulk Bonus"]);
    const styled = "<style>td > b { color: red } i < b</style><p>Net Pay</p><script>run(a > b, c < d)</script>";
    expect(textsIn(`export const html = \`${styled}\`;`)).toEqual(["Net Pay"]);
    expect(textsIn('export const label = (status) => status.replaceAll("_", " ");')).toEqual(["stored code"]);
    expect(textsIn('export const head = (cell) => { cell.value = "Grand Total"; };')).toEqual(["Grand Total"]);
    expect(textsIn('export const label = (key) => key.replace(/([A-Z])/g, " $1").toLowerCase();')).toEqual([
      "stored code",
    ]);
    expect(textsIn("export const Size = ({ size }) => <b>{size[0].toUpperCase() + size.slice(1)}</b>;")).toEqual([
      "stored code",
    ]);
  });

  it("finds text a helper returns, and catalog text read once while the file loads", () => {
    expect(textsIn("export function age(minutes) { return `${minutes}m ago`; }")).toEqual(["{}m ago"]);
    const catalog = 'import { stockText } from "@/i18n/catalog/stock";';
    expect(textsIn(`${catalog} export const column = { footer: stockText("stock.total") };`)).toEqual([
      'stockText("stock.total")',
    ]);
    expect(textsIn(`${catalog} export const column = () => ({ footer: stockText("stock.total") });`)).toEqual([]);
  });

  it.each([
    ["a key", '<p>{t("a.save")}</p>'],
    ["a comparison", '<p>{["Admin", "Owner"].includes(name) ? t("a.save") : null}</p>'],
    ["text given in every language", '<p>{t("Save sheet", "حفظ الورقة", "Enregistrer la feuille")}</p>'],
    ["a class name", '<p className={busy ? "text-red-700 dark:text-red-300" : ""} />'],
  ])("accepts %s", (_name, body) => {
    expect(textsIn(component(body))).toEqual([]);
  });

  it("fails a new page, and passes it once its label is in a dictionary or listed with a reason", () => {
    const client = directoryWith({ "pages/New.tsx": 'export const columns = [{ header: "Unit cost" }];' });
    const none = { dictionary: new Set<string>(), keepAsWritten: {} };
    expect(sourceProblems(client, none)).toEqual(['client/src/pages/New.tsx:1: "Unit cost" (header)']);
    expect(sourceProblems(client, { ...none, dictionary: new Set(["Unit cost"]) })).toEqual([]);
    const keepAsWritten = { "pages/New.tsx": { reason: "Import column.", texts: ["Unit cost"] } };
    expect(sourceProblems(client, { ...none, keepAsWritten })).toEqual([]);
  });

  it("explains every exception, and each one still applies", () => {
    for (const [file, { reason, texts }] of Object.entries(exceptions.keepAsWritten)) {
      expect(reason.length, file).toBeGreaterThan(10);
      const found = findInterfaceText(fs.readFileSync(path.resolve("client/src", file), "utf8"), file);
      expect(
        found.map(({ text }) => text),
        file
      ).toEqual(expect.arrayContaining(texts));
    }
  });
});

describe("rendered text", () => {
  const context = { data: new Set(["Main cash"]), english: new Set(["Save", "Date"]), validFrench: new Set(["Date"]) };

  it("reports English left on an Arabic or French screen, but not business data or codes", () => {
    const texts = ["Save", "Date", "Main cash", "ACC-1 · Main cash", "حفظ", "USD"];
    expect(untranslatedTexts({ ...context, texts, language: "ar" })).toEqual(["Save", "Date"]);
    expect(untranslatedTexts({ ...context, texts, language: "fr" })).toEqual(["Save"]);
  });
});
