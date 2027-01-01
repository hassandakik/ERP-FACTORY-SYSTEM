import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { auditUiUnificationRatchet } from "../scripts/audit-ui-unification-ratchet.mjs";

const projectRoot = path.resolve(__dirname, "..");
const script = path.join(projectRoot, "scripts", "audit-ui-unification-ratchet.mjs");

const CHECK_IDS = [
  "native-confirm",
  "raw-export",
  "bare-page-title",
  "component-state-tabs",
  "hand-built-usd",
  "icon-button-name",
  "raw-table",
  "ad-hoc-dialog-form",
  "button-style-override",
  "raw-save",
  "raw-refresh",
];

// One violation per check, each in its own page file.
const VIOLATIONS: Record<string, string> = {
  "SavePage.ts": `export function useSave() {
  // useMutation( in a comment is not a save
  return useMutation<void>({ mutationFn: save });
}
`,
  "RefreshPage.ts": `export const refresh = () => void queryClient.invalidateQueries({ queryKey: ["/x"] });
`,
  "ConfirmPage.tsx": `export function ConfirmPage() {
  const remove = () => {
    if (!window.confirm("Delete?")) return;
  };
  return <button onClick={remove}>Delete</button>;
}
`,
  "ExportPage.tsx": `import * as XLSX from "xlsx-js-style";
export function ExportPage() {
  return <button onClick={() => XLSX.utils.book_new()}>Export</button>;
}
`,
  "TitlePage.tsx": `export function TitlePage() {
  return <h1 className="text-2xl">Stock</h1>;
}
`,
  "HubPage.tsx": `import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
export function HubPage() {
  const [tab, setTab] = useState("one");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
`,
  "MoneyPage.tsx": `export function MoneyPage({ amount }: { amount: number }) {
  return <span>{\`$\${amount.toFixed(2)}\`}</span>;
}
`,
  "IconPage.tsx": `import { Trash2 } from "lucide-react";
export function IconPage({ onDelete }: { onDelete: () => void }) {
  return (
    <Button variant="ghost" size="icon" onClick={() => onDelete()}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
`,
  "TablePage.tsx": `export function TablePage({ rows }: { rows: string[] }) {
  return (
    <table className="w-full text-sm">
      <tbody>{rows.map((row) => <tr key={row}><td>{row}</td></tr>)}</tbody>
    </table>
  );
}
`,
};

VIOLATIONS["DialogPage.tsx"] = `export function DialogPage({ open }: { open: boolean }) {
  return (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>Rename</DialogTitle>
        <Input aria-label="Name" />
        <Button onClick={() => {}}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}
`;

VIOLATIONS["ButtonPage.tsx"] = `export function ButtonPage({ active }: { active: boolean }) {
  return <Button className={active ? "bg-orange-600 text-white" : "w-full"}>Post</Button>;
}
`;

// Code that uses the shared pieces must not be counted.
const CLEAN = `import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { formatUsd } from "@/lib/moneyDisplay";
import type ExcelJS from "exceljs";
export function CleanPage({ amount, sheet }: { amount: number; sheet?: ExcelJS.Worksheet }) {
  const [tab, setTab] = useHubQueryState({ key: "tab", allowedValues: ["one"], defaultValue: "one" });
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <span>{formatUsd(amount)}</span>
      <span>{\`\${amount.toFixed(1)}%\`}</span>
      {sheet ? null : null}
      <Button size="sm" variant={tab === "h-9" ? "default" : "outline"} className="w-full gap-2 sm:w-auto">Add</Button>
    </Tabs>
  );
}
`;

const temporaryRoots: string[] = [];

function makeFixture(baseline: Record<string, Record<string, number>>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ui-unification-ratchet-"));
  temporaryRoots.push(root);
  const pagesDir = path.join(root, "fixture-src", "pages");
  fs.mkdirSync(pagesDir, { recursive: true });
  for (const [name, source] of Object.entries(VIOLATIONS)) fs.writeFileSync(path.join(pagesDir, name), source);
  fs.writeFileSync(path.join(pagesDir, "CleanPage.tsx"), CLEAN);
  // A test file with every violation is ignored.
  fs.writeFileSync(path.join(pagesDir, "ConfirmPage.test.tsx"), Object.values(VIOLATIONS).join("\n"));

  const configPath = path.join(root, "ratchet.json");
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      scan: {
        root: "fixture-src",
        pagesRoot: "fixture-src/pages/",
        extensions: [".ts", ".tsx"],
        excludeDirectories: ["node_modules", "__tests__"],
      },
      exportHelperAllowlist: [],
      moneyHelperAllowlist: [],
      baseline,
    })
  );
  return { root, configPath };
}

function run(root: string, configPath: string, update = false) {
  return spawnSync(process.execPath, [script, "--root", root, "--config", configPath], {
    cwd: projectRoot,
    encoding: "utf8",
    env: { ...process.env, UPDATE_UI_UNIFICATION_BASELINE: update ? "1" : "0" },
  });
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("UI unification ratchet", () => {
  it("fails on one new violation in each check and names the fix", () => {
    const { root, configPath } = makeFixture({});
    const result = run(root, configPath);

    expect(result.status).toBe(1);
    for (const id of CHECK_IDS) expect(result.stderr.includes(`[${id}]`)).toBe(true);
    expect(result.stderr.includes("How to fix")).toBe(true);

    const report = auditUiUnificationRatchet({ root, configPath });
    const failed = report.failures.map((failure: { check: string; file: string }) => [failure.check, failure.file]);
    expect(failed.sort()).toEqual(
      [
        ["bare-page-title", "fixture-src/pages/TitlePage.tsx"],
        ["component-state-tabs", "fixture-src/pages/HubPage.tsx"],
        ["hand-built-usd", "fixture-src/pages/MoneyPage.tsx"],
        ["native-confirm", "fixture-src/pages/ConfirmPage.tsx"],
        ["raw-export", "fixture-src/pages/ExportPage.tsx"],
        ["icon-button-name", "fixture-src/pages/IconPage.tsx"],
        ["raw-table", "fixture-src/pages/TablePage.tsx"],
        ["ad-hoc-dialog-form", "fixture-src/pages/DialogPage.tsx"],
        ["button-style-override", "fixture-src/pages/ButtonPage.tsx"],
        ["raw-save", "fixture-src/pages/SavePage.ts"],
        ["raw-refresh", "fixture-src/pages/RefreshPage.ts"],
      ].sort()
    );
  });

  it("passes at the baseline and asks for the baseline to be lowered when a count falls", () => {
    const baseline = {
      "native-confirm": { "fixture-src/pages/ConfirmPage.tsx": 1 },
      "raw-export": { "fixture-src/pages/ExportPage.tsx": 1 },
      "bare-page-title": { "fixture-src/pages/TitlePage.tsx": 2 },
      "component-state-tabs": { "fixture-src/pages/HubPage.tsx": 1 },
      "hand-built-usd": { "fixture-src/pages/MoneyPage.tsx": 1 },
      "icon-button-name": { "fixture-src/pages/IconPage.tsx": 1 },
      "raw-table": { "fixture-src/pages/TablePage.tsx": 1 },
      "ad-hoc-dialog-form": { "fixture-src/pages/DialogPage.tsx": 1 },
      "button-style-override": { "fixture-src/pages/ButtonPage.tsx": 1 },
      "raw-save": { "fixture-src/pages/SavePage.ts": 1 },
      "raw-refresh": { "fixture-src/pages/RefreshPage.ts": 1 },
    };
    const { root, configPath } = makeFixture(baseline);
    const result = run(root, configPath);

    expect(result.status).toBe(0);
    expect(result.stderr.includes('lower baseline.bare-page-title["fixture-src/pages/TitlePage.tsx"] to 1')).toBe(true);
  });

  it("rewrites only downward and leaves the baseline untouched on growth", () => {
    const title = "fixture-src/pages/TitlePage.tsx";
    const confirm = "fixture-src/pages/ConfirmPage.tsx";
    const { root, configPath } = makeFixture({
      "native-confirm": { [confirm]: 1 },
      "raw-export": { "fixture-src/pages/ExportPage.tsx": 1 },
      "bare-page-title": { [title]: 2 },
      "component-state-tabs": { "fixture-src/pages/HubPage.tsx": 1 },
      "hand-built-usd": { "fixture-src/pages/MoneyPage.tsx": 1 },
      "icon-button-name": { "fixture-src/pages/IconPage.tsx": 1 },
      "raw-table": { "fixture-src/pages/TablePage.tsx": 1 },
      "ad-hoc-dialog-form": { "fixture-src/pages/DialogPage.tsx": 1 },
      "button-style-override": { "fixture-src/pages/ButtonPage.tsx": 1 },
      "raw-save": { "fixture-src/pages/SavePage.ts": 1 },
      "raw-refresh": { "fixture-src/pages/RefreshPage.ts": 1 },
    });
    fs.rmSync(path.join(root, confirm));
    expect(run(root, configPath, true).status).toBe(0);

    const tightenedConfig = fs.readFileSync(configPath, "utf8");
    const { baseline } = JSON.parse(tightenedConfig);
    expect(baseline["native-confirm"]).toEqual({});
    expect(baseline["bare-page-title"]).toEqual({ [title]: 1 });

    fs.writeFileSync(path.join(root, confirm), VIOLATIONS["ConfirmPage.tsx"]);
    const blocked = run(root, configPath, true);
    expect(blocked.status).toBe(1);
    expect(blocked.stderr).toContain("[native-confirm]");
    expect(fs.readFileSync(configPath, "utf8")).toBe(tightenedConfig);
  });

  it("does not count a deliberately local tab list", () => {
    const { root, configPath } = makeFixture({});
    const hub = path.join(root, "fixture-src", "pages", "HubPage.tsx");
    fs.writeFileSync(
      hub,
      VIOLATIONS["HubPage.tsx"].replace(
        "    <Tabs value",
        "    // ui-unification-local-tabs: dialog-only views\n    <Tabs value"
      )
    );
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["component-state-tabs"]).toEqual({});
  });

  it("counts buttons that restyle themselves, not ones that only set layout", () => {
    const { root, configPath } = makeFixture({});
    fs.writeFileSync(
      path.join(root, "fixture-src", "pages", "ButtonPage.tsx"),
      `export function ButtonPage({ tab }: { tab: string }) {
  return (
    <>
      <Button className="rounded-xl">Add</Button>
      <Button className="hover:shadow-md">Add</Button>
      <Button className="dark:hover:bg-violet-500/20">Add</Button>
      <Button size="sm" className={cn("gap-2", tab === "all" && "h-9")}>All</Button>
      <Button className={\`uppercase \${tab}\`}>Post</Button>
      <Button size="icon" className="h-9 w-9 rounded-full"><Plus /></Button>
      <Button className="h-7 w-full text-muted-foreground sm:w-auto">Edit</Button>
      <Button className={tab === "rounded-xl" ? "ms-auto" : undefined}>Close</Button>
      <button className="rounded-xl bg-blue-600">Tile</button>
      <RowsExportMenu className="h-9 rounded-xl" title="Stock" rows={[]} columns={[]} />
    </>
  );
}
`
    );
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["button-style-override"]).toEqual({ "fixture-src/pages/ButtonPage.tsx": 6 });
  });

  it("counts only icon-only buttons that have no accessible name", () => {
    const { root, configPath } = makeFixture({});
    fs.writeFileSync(
      path.join(root, "fixture-src", "pages", "IconPage.tsx"),
      `export function IconPage({ a11y }: { a11y: object }) {
  return (
    <>
      <Button size="icon" aria-label="Delete"><Trash2 /></Button>
      <Button size="icon" title="Edit"><Pencil /></Button>
      <Button size="icon"><X /><span className="sr-only">Close</span></Button>
      <Button size="icon" {...a11y}><Plus /></Button>
      <Button size="sm"><Save /> Save</Button>
      <button type="button" onClick={() => {}}>
        <Pencil />
      </button>
      <Button size="icon-sm" onClick={() => {}}><X /></Button>
    </>
  );
}
`
    );
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["icon-button-name"]).toEqual({ "fixture-src/pages/IconPage.tsx": 2 });
  });

  it('counts "$" joined to the shared formatNumber and to a local helper of that name', () => {
    const { root, configPath } = makeFixture({});
    const pagesDir = path.join(root, "fixture-src", "pages");
    fs.writeFileSync(
      path.join(pagesDir, "MoneyPage.tsx"),
      `import { formatNumber as formatAmount } from "@/lib/format/numbers";
export const total = (n: number) => "$" + formatAmount(n, { minimumFractionDigits: 2 });
export const label = (n: number) => \`$\${formatAmount(n)}\`;
`
    );
    fs.writeFileSync(
      path.join(pagesDir, "LocalPage.tsx"),
      `const formatNumber = (n: number) => String(n);
export const total = (n: number) => "$" + formatNumber(n);
`
    );
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["hand-built-usd"]).toEqual({
      "fixture-src/pages/LocalPage.tsx": 1,
      "fixture-src/pages/MoneyPage.tsx": 2,
    });
  });

  it("counts JSX tables only, outside the shared table components", () => {
    const { root, configPath } = makeFixture({});
    const pages = path.join(root, "fixture-src", "pages");
    fs.writeFileSync(
      path.join(pages, "TablePage.tsx"),
      `export const printHtml = (rows: string[]) => \`<table><tr><td>\${rows.join("")}</td></tr></table>\`;
export function TablePage() {
  return (
    <>
      <Table><TableBody /></Table>
      <table />
      <DataTable columns={[]} rows={[]} rowKey={() => 1} />
    </>
  );
}
`
    );
    fs.writeFileSync(path.join(pages, "SharedTable.tsx"), "export const SharedTable = () => <table />;\n");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.tableComponentAllowlist = ["fixture-src/pages/SharedTable.tsx"];
    fs.writeFileSync(configPath, JSON.stringify(config));
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["raw-table"]).toEqual({ "fixture-src/pages/TablePage.tsx": 2 });
  });

  it("does not count a dialog built with FormDialog, a dialog without fields, or a field outside a dialog", () => {
    const { root, configPath } = makeFixture({});
    const pages = path.join(root, "fixture-src", "pages");
    fs.writeFileSync(
      path.join(pages, "DialogPage.tsx"),
      `export function DialogPage({ form }: { form: object }) {
  return (
    <FormDialog open form={form} title="Rename" onOpenChange={() => {}} onSubmit={() => {}}>
      <FormTextField name="name" label="Name" />
      <Input aria-label="Search" />
    </FormDialog>
  );
}
`
    );
    fs.writeFileSync(
      path.join(pages, "InfoDialog.tsx"),
      "export const InfoDialog = () => <Dialog open><DialogContent><DialogTitle>Info</DialogTitle></DialogContent></Dialog>;\n"
    );
    fs.writeFileSync(
      path.join(pages, "SearchBar.tsx"),
      'export const SearchBar = () => <Input aria-label="Search" />;\n'
    );
    const report = auditUiUnificationRatchet({ root, configPath });
    expect(report.measured["ad-hoc-dialog-form"]).toEqual({});
  });

  it("passes on the repository at its committed baseline", () => {
    const result = spawnSync(process.execPath, [script], { cwd: projectRoot, encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout.includes("UI unification ratchet verified")).toBe(true);
  });
});
