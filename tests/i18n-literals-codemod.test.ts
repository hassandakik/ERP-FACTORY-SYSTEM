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
  return { total, onError: saveErrorToast(toast, { title: "Sale not saved" }) };
}
`;

const SENTENCES = `import { Link } from "wouter";

export function BaleNotice({ items, name, busy, error }: Props) {
  return (
    <section title={busy ? "Please wait" : "Ready"}>
      <p>
        Delete <strong>{name}</strong> and {items.length} linked bale{items.length === 1 ? "" : "s"}?
      </p>
      <p>
        <b>Note:</b> This cannot be undone.
      </p>
      <p>Moved {items.length} box{suffix(items)}</p>
      <button aria-label={\`Remove \${items.length} row\${items.length === 1 ? "" : "s"}\`}>{busy ? "Saving..." : "Save"}</button>
      <span>{error || "Could not save"}</span>
      <p>
        This will <em>{busy ? "Archive it" : name}</em> later.
      </p>
      <span>{busy === "Ready"}</span>
      <span data-business-value>{busy ? "Paid in full" : ""}</span>
    </section>
  );
}
`;

function runCodemod(fixture = FIXTURE, runs = 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-codemod-"));
  const file = path.join(dir, "SaleSummary.tsx");
  const catalogDir = path.join(dir, "catalog");
  fs.writeFileSync(file, fixture);
  const run = () =>
    spawnSync(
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
  for (let i = 0; i < runs; i++) {
    const result = run();
    expect(result.status, result.stderr).toBe(0);
  }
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
    expect(source).toContain('<h2>{t("demo.saleSummary")}</h2>');
    expect(source).toContain('tNode("demo.customerBoughtItems", { name, count })');
    expect(source).toContain('placeholder={t("demo.searchItems")}');
    expect(source).toContain('title: t("demo.saleSaved")');
    expect(source).toContain('description: t("demo.savedLines", { count: String(count) })');
    // Outside components the page language is read at call time.
    expect(source).toContain('toast({ title: demoText("demo.saleExported") });');
    expect(source).toContain('saveErrorToast(toast, { title: demoText("demo.saleNotSaved") })');
    // Edge spaces of a {" · "} literal are kept.
    expect(source).toMatch(/\{" "\}\s*\{tNode\("demo\.pending", \{ count \}\)\}/);
    // A use* function that calls no hook gets no hook (it may be called as a plain function).
    expect(source).toContain('toast({ title: demoText("demo.noticeSent") })');
    expect(english["demo.pending"]).toBe("· {count} pending");
    // JSX in render helpers becomes a component that follows the language.
    expect(source).toContain('<DemoMessage k="demo.status" params={{ label }} />');
    // Memoized JSX cannot hold the language it was built in, so it gets that component too.
    expect(source).toContain('<p><DemoMessage k="demo.memoText" /></p>');
    // Module-level constants and <code> are left as they are.
    expect(source).toContain('const LABELS = { idle: "Idle state" };');
    expect(source).toContain("<code>Do not translate</code>");

    expect(english).toMatchObject({
      "demo.saleSummary": "Sale summary",
      "demo.customerBoughtItems": "Customer {name} bought {count} items",
      "demo.savedLines": "Saved {count} lines",
      "demo.searchItems": "Search items",
    });
    expect(fs.existsSync(path.join(catalogDir, "demo.ar.json"))).toBe(true);
    expect(fs.existsSync(path.join(catalogDir, "demo.ts"))).toBe(true);

    const before = scanLiterals(FIXTURE, "SaleSummary.tsx").length;
    const after = scanLiterals(source, "SaleSummary.tsx").length;
    expect(before).toBeGreaterThan(5);
    expect(after).toBe(0);
  });

  it("keeps a sentence whole around inline elements, plurals and conditional text", () => {
    const { source, english } = runCodemod(SENTENCES);

    expect(english["demo.deleteAndLinkedBales_one"]).toBe("Delete {name} and {count} linked bale?");
    expect(english["demo.deleteAndLinkedBales_other"]).toBe("Delete {name} and {count} linked bales?");
    expect(source).toContain(
      'tNode("demo.deleteAndLinkedBales", { count: items.length, name: <strong>{name}</strong> })'
    );
    expect(source).toContain('<b>{t("demo.note")}</b> {t("demo.thisCannotBeUndone")}');
    // A template prints the raw number, so the shown value is a string beside the plural count.
    expect(english["demo.removeRows_one"]).toBe("Remove {count2} row");
    expect(source).toContain("{ count: items.length, count2: String(items.length) }");
    expect(source).toContain('title={busy ? t("demo.pleaseWait") : t("demo.ready")}');
    expect(source).toContain('{busy ? t("demo.saving") : t("demo.save")}');
    expect(source).toContain('{error || t("demo.couldNotSave")}');
    expect(source).toContain('<em>{busy ? t("demo.archiveIt") : name}</em>');
    expect(english["demo.thisWillLater"]).toBe("This will {value} later.");
    // Compared text and business values are never translated.
    expect(source).toContain('<span>{busy === "Ready"}</span>');
    expect(source).toContain('{busy ? "Paid in full" : ""}');
  });

  it("extends a file that already uses the catalog and is stable when run again", () => {
    const once = runCodemod(SENTENCES);
    expect(runCodemod(SENTENCES, 2).source).toBe(once.source);

    const extended = runCodemod(once.source.replace("</section>", "<h2>New heading</h2></section>"));
    expect(extended.source).toContain('<h2>{t("demo.newHeading")}</h2>');
    expect(extended.source.match(/useModuleTranslation\(demoCatalog\)/g)).toHaveLength(1);
    expect(extended.source.match(/@\/i18n\/catalog\/demo/g)).toHaveLength(1);
  });
});
