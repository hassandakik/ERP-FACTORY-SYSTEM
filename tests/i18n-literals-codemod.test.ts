/**
 * The keyed-translation codemod (system audit 2026-12-09 item 3.1) run on a
 * fixture component: literals become catalog keys, sentences keep their
 * expressions as parameters, module-level constants are left alone, and the
 * shared detector no longer finds the converted literals.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs script helper without type declarations
import { scanLiterals } from "../scripts/codemods/lib/i18nLiteralScan.mjs";

const FIXTURE = `import { useMemo } from "react";
import { toast } from "@/hooks/use-toast";

const LABELS = { idle: "Idle state" };

export function SaleSummary({ count, name, onSave }: { count: number; name: string; onSave: () => void }) {
  const save = () => {
    onSave();
    toast({ title: "Sale saved", description: \`Saved \${count} lines\` });
  };
  return (
    <section>
      <h2>Sale summary</h2>
      <p>
        Customer {name} bought {count} items
      </p>
      <input placeholder="Search items" aria-label="Search items" />
      <code>Do not translate</code>
      <button onClick={save}>Save</button>
      <span>{LABELS.idle}</span>
      <small>
        <b>{name}</b>
        {" · "}
        {count} pending
      </small>
    </section>
  );
}

function renderBadge(label: string) {
  return <span>Status {label}</span>;
}

export function MemoNote() {
  const note = useMemo(() => <p>Memo text</p>, []);
  return <div>{note}{renderBadge("x")}</div>;
}

export function useSaleNotice() {
  return () => toast({ title: "Notice sent" });
}

export function describeSale(total: number) {
  toast({ title: "Sale exported" });
  return total;
}
`;

function runCodemod() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-codemod-"));
  const file = path.join(dir, "SaleSummary.tsx");
  const catalogDir = path.join(dir, "catalog");
  fs.writeFileSync(file, FIXTURE);
  const result = spawnSync(
    process.execPath,
    [
      path.join("scripts", "codemods", "i18n-literals-to-keys.mjs"),
      "--module",
      "demo",
      "--catalog-dir",
      catalogDir,
      file,
    ],
    { encoding: "utf8" }
  );
  expect(result.status, result.stderr).toBe(0);
  return {
    source: fs.readFileSync(file, "utf8"),
    english: JSON.parse(fs.readFileSync(path.join(catalogDir, "demo.en.json"), "utf8")) as Record<string, string>,
    catalogDir,
  };
}

describe("i18n literals codemod", () => {
  it("moves component text, props and toasts into the module catalog", () => {
    const { source, english, catalogDir } = runCodemod();

    expect(source).toContain("const { t, tNode } = useModuleTranslation(demoCatalog);");
    expect(source).toContain('<h2>{t("demo.saleSummary.saleSummary")}</h2>');
    expect(source).toContain('tNode("demo.saleSummary.customerBoughtItems", { name, count })');
    expect(source).toContain('placeholder={t("demo.saleSummary.searchItems")}');
    expect(source).toContain('title: t("demo.saleSummary.saleSaved")');
    expect(source).toContain('description: t("demo.saleSummary.savedLines", { count: String(count) })');
    // Outside components the page language is read at call time.
    expect(source).toContain('toast({ title: demoText("demo.saleSummary.saleExported") });');
    // Edge spaces of a {" · "} literal are kept.
    expect(source).toMatch(/\{" "\}\s*\{tNode\("demo\.saleSummary\.pending", \{ count \}\)\}/);
    // A use* function that calls no hook gets no hook (it may be called as a plain function).
    expect(source).toContain('toast({ title: demoText("demo.saleSummary.noticeSent") })');
    expect(english["demo.saleSummary.pending"]).toBe("· {count} pending");
    // JSX in render helpers becomes a component that follows the language.
    expect(source).toContain('<DemoMessage k="demo.saleSummary.status" params={{ label }} />');
    // Module-level constants, memoized values and <code> are left as they are.
    expect(source).toContain("<p>Memo text</p>");
    expect(source).toContain('const LABELS = { idle: "Idle state" };');
    expect(source).toContain("<code>Do not translate</code>");

    expect(english).toMatchObject({
      "demo.saleSummary.saleSummary": "Sale summary",
      "demo.saleSummary.customerBoughtItems": "Customer {name} bought {count} items",
      "demo.saleSummary.savedLines": "Saved {count} lines",
      "demo.saleSummary.searchItems": "Search items",
    });
    expect(fs.existsSync(path.join(catalogDir, "demo.ar.json"))).toBe(true);
    expect(fs.existsSync(path.join(catalogDir, "demo.ts"))).toBe(true);

    const before = scanLiterals(FIXTURE, "SaleSummary.tsx").length;
    const after = scanLiterals(source, "SaleSummary.tsx").length;
    expect(before).toBeGreaterThan(5);
    expect(after).toBe(1); // the memoized "Memo text"
  });
});
