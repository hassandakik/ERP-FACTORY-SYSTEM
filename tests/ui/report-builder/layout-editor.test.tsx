/** Report layout editor: worksheets, sections, placement, formatting, undo and saving a draft. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { TemplateSection } from "@shared/reportBuilder/templateDefinition";
import { contractsTable, definitionWith, titleLabel, uuid } from "./reportFixtures";
import {
  click,
  expand,
  group,
  lastSent,
  openEditor,
  refused,
  region,
  saveDraft,
  sentCount,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const open = async (sections: unknown[] = [titleLabel], extra = {}) => {
  const template = storedTemplate(1, definitionWith(sections, extra));
  return { template, page: await openEditor(template) };
};
const cell = (name: string) => screen.getByRole("button", { name });
const type = (label: string, value: string, scope: HTMLElement = document.body) =>
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const sheetNames = () =>
  within(region("Report layout editor"))
    .getAllByRole("button", { pressed: undefined })
    .filter((b) => b.closest('[aria-label="Worksheets"]') && b.textContent !== "Add worksheet")
    .map((b) => b.textContent);
const only = (sections: TemplateSection[]) => {
  expect(sections).toHaveLength(1);
  return sections[0];
};

describe("worksheets", () => {
  it("adds, renames, reorders and removes sheets, and saves exactly the result", async () => {
    const { template, page } = await open();
    await click(page, "Add worksheet");
    expect(sheetNames()).toEqual(["Summary", "Sheet 1"]);
    type("Worksheet name", "Detail");
    await click(page, "Rename");
    await click(page, "Move left");
    expect(sheetNames()).toEqual(["Detail", "Summary"]);
    await click(page, "Move left");
    expect(sheetNames()).toEqual(["Detail", "Summary"]);
    await click(page, "Move right");
    await click(page, "Add worksheet");
    await click(page, "Remove sheet");
    await click(page, "Cancel");
    expect(sheetNames()).toEqual(["Summary", "Detail", "Sheet 1"]);
    await click(page, "Remove sheet");
    await click(page, "Confirm remove sheet");
    const saved = await saveDraft(page, template);
    expect(saved.worksheets.map((s) => s.name)).toEqual(["Summary", "Detail"]);
    expect(screen.getByText("Saved draft")).toBeVisible();
  });

  it("refuses a name Excel would reject or that is already used, and keeps the sheet", async () => {
    const { page } = await open();
    type("Worksheet name", "Q1/Q2");
    await click(page, "Rename");
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid Excel sheet name");
    await click(page, "Add worksheet");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    type("Worksheet name", "summary");
    await click(page, "Rename");
    expect(screen.getByRole("alert")).toHaveTextContent("Duplicate worksheet");
    expect(sheetNames()).toEqual(["Summary", "Sheet 1"]);
  });
});

describe("sections", () => {
  it("adds a label at the chosen cell and edits its text, span and anchor", async () => {
    const { template, page } = await open([]);
    type("Go to row", "20");
    type("Go to column", "12");
    type("Go to row", "0");
    await click(page, "Add label");
    expect(cell("L20 section1")).toHaveTextContent("New label");
    const editor = group("section1 · label");
    type("Text", "Totals", editor);
    type("Merged column span", "3", editor);
    type("Anchor row", "2", editor);
    type("Anchor column", "1", editor);
    await click(page, "Apply placement and text", editor);
    const saved = await saveDraft(page, template);
    expect(only(saved.worksheets[0].sections)).toEqual({
      key: "section1",
      kind: "label",
      anchor: { row: 2, column: 1 },
      text: "Totals",
      span: 3,
    });
  });

  it("places a section relative to another one, and refuses a circular placement", async () => {
    const { template, page } = await open();
    type("Go to row", "5");
    await click(page, "Add placeholder");
    const editor = () => group("section1 · pending");
    type("Text", "Rent per unit", editor());
    type("Placement", "title", editor());
    type("Direction", "right", editor());
    type("Gap", "2", editor());
    await click(page, "Apply placement and text", editor());
    expect(cell("E5 section1")).toHaveTextContent("Rent per unit");
    type("Direction", "below", editor());
    await click(page, "Apply placement and text", editor());
    expect(cell("A4 section1")).toHaveTextContent("Rent per unit");
    await page.user.click(cell("A1 title"));
    type("Placement", "section1", group("title · label"));
    await click(page, "Apply placement and text");
    expect(screen.getByRole("alert")).toHaveTextContent("Missing or cyclic section dependency");
    const saved = await saveDraft(page, template);
    expect(saved.worksheets[0].sections[1]).toMatchObject({
      placement: { relativeTo: "title", direction: "below", gap: 2 },
      label: "Rent per unit",
    });
  });

  it("turns a placeholder into a table in the same place", async () => {
    const { template, page } = await open([
      { key: "area", kind: "pending", anchor: { row: 6, column: 2 }, label: "Map me" },
    ]);
    await page.user.click(cell("B6 area"));
    expect(screen.getByRole("button", { name: /Map placeholder/ })).toBeDisabled();
    type("Table source", "source3");
    await click(page, /Map placeholder/);
    const saved = await saveDraft(page, template);
    expect(only(saved.worksheets[0].sections)).toMatchObject({
      key: "area",
      kind: "table",
      anchor: { row: 6, column: 2 },
      bindingKey: "source3",
    });
  });

  it("adds a table from the chosen source and removes a section", async () => {
    const { template, page } = await open();
    expect(screen.getByRole("button", { name: "Add table" })).toBeDisabled();
    type("Table source", "source3");
    type("Go to row", "4");
    await click(page, "Add table");
    await page.user.click(cell("A1 title"));
    await click(page, "Remove selected section");
    expect(screen.queryByRole("button", { name: "Remove selected section" })).not.toBeInTheDocument();
    const saved = await saveDraft(page, template);
    expect(only(saved.worksheets[0].sections)).toMatchObject({
      kind: "table",
      anchor: { row: 4, column: 1 },
      columns: [{ field: "recordId", header: "Record ID" }],
    });
  });

  it("keeps a section other sections depend on", async () => {
    const child = { ...titleLabel, key: "note", placement: { relativeTo: "title", direction: "below" } };
    const { page } = await open([titleLabel, child]);
    await page.user.click(cell("A1 title"));
    await click(page, "Remove selected section");
    expect(screen.getByRole("alert")).toHaveTextContent("Missing or cyclic section dependency");
    expect(cell("A1 title")).toBeVisible();
  });

  it("warns about overlaps and sections beyond the sheet, and jumps to them from the list", async () => {
    const outside = { ...titleLabel, key: "far", anchor: { row: 50000, column: 512 }, span: 2 };
    const { page } = await open([titleLabel, { ...titleLabel, key: "clash", anchor: { row: 1, column: 2 } }, outside]);
    expect(screen.getByRole("alert")).toHaveTextContent(/overlap or exceed supported bounds/);
    expect(screen.getByRole("button", { name: "title · A1 — review" })).toBeVisible();
    await click(page, "far · SR50000 — review");
    expect(cell("SR50000 far")).toHaveAttribute("aria-pressed", "true");
    expect(group("far · label")).toBeVisible();
  });
});

describe("advanced JSON", () => {
  const apply = async (page: PilotPage, label: string, button: string, value: string) => {
    type(label, value);
    await click(page, button);
  };

  it("applies a typed section configuration but never a changed key or broken JSON", async () => {
    const { template, page } = await open();
    await page.user.click(cell("A1 title"));
    await expand(page, "Advanced typed section configuration");
    const refusal = "Invalid configuration JSON or changed section key.";
    await apply(page, "Section configuration", "Apply configuration", "{");
    expect(screen.getByText(refusal)).toBeVisible();
    const renamed = JSON.stringify({ ...titleLabel, key: "other" });
    await apply(page, "Section configuration", "Apply configuration", renamed);
    expect(screen.getByText(refusal)).toBeVisible();
    const longer = JSON.stringify({ ...titleLabel, span: 4 });
    await apply(page, "Section configuration", "Apply configuration", longer);
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(only((await saveDraft(page, template)).worksheets[0].sections)).toMatchObject({ span: 4 });
  });

  it("replaces the source bindings, refusing broken JSON and bindings still in use", async () => {
    const { template, page } = await open([contractsTable]);
    const label = "Source binding configuration";
    await expand(page, "Advanced source binding configuration");
    await apply(page, label, "Apply bindings", "nope");
    expect(screen.getByText("Invalid binding JSON.")).toBeVisible();
    await apply(page, label, "Apply bindings", "[]");
    expect(screen.getByText("Invalid table binding or duplicate field")).toBeVisible();
    const one = JSON.stringify([template.versions[0].definition.bindings[2]]);
    await apply(page, label, "Apply bindings", one);
    expect((await saveDraft(page, template)).bindings.map((b) => b.key)).toEqual(["source3"]);
  });
});

describe("formatting", () => {
  it("sets fill, text colour and bold for the selected section and keeps other rules", async () => {
    const formatting = {
      overrides: [
        { sectionKey: "title", role: "all", style: { italic: true } },
        { sectionKey: "title", role: "label", style: { wrapText: true } },
      ],
    };
    const { template, page } = await open([], {
      worksheets: [{ key: "sheet1", name: "Summary", sections: [titleLabel], formatting }],
    });
    expect(screen.getByRole("button", { name: "Apply section style" })).toBeDisabled();
    await page.user.click(cell("A1 title"));
    const panel = group("Formatting");
    for (const name of ["Override fill", "Override text color", "Override bold", "Bold"])
      await page.user.click(within(panel).getByRole("checkbox", { name }));
    type("Fill color", "#ff0000", panel);
    type("Text color", "#00ff00", panel);
    await click(page, "Apply section style", panel);
    const saved = await saveDraft(page, template);
    expect(saved.worksheets[0].formatting?.overrides).toEqual([
      { sectionKey: "title", role: "label", style: { wrapText: true } },
      {
        sectionKey: "title",
        role: "all",
        style: { italic: true, fill: "#FF0000", fontColor: "#00FF00", bold: true },
      },
    ]);
  });

  it("explains refused formatting in words, not as a JSON dump", async () => {
    const { template, page } = await open();
    const label = "Worksheet formatting configuration";
    await expand(page, "Style samples, dimensions and automatic rules");
    type(label, "{");
    await click(page, "Apply formatting");
    expect(screen.getByText("Invalid formatting JSON.")).toBeVisible();
    type(label, JSON.stringify({ columnWidths: [{ column: 1, width: 900 }] }));
    await click(page, "Apply formatting");
    const alert = screen.getAllByRole("alert")[0];
    expect(alert).toHaveTextContent(/expected number to be <=255/);
    expect(alert).not.toHaveTextContent(/[{[]/);
    type(label, JSON.stringify({ columnWidths: [{ column: 1, width: 30 }] }));
    await click(page, "Apply formatting");
    const saved = await saveDraft(page, template);
    expect(saved.worksheets[0].formatting?.columnWidths).toEqual([{ column: 1, width: 30 }]);
  });
});

describe("history and saving", () => {
  it("undoes and redoes edits and only offers saving when something changed", async () => {
    const { page } = await open();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    await click(page, "Add worksheet");
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    expect(screen.getByText("Save the draft before previewing it.")).toBeVisible();
    await click(page, "Undo");
    expect(sheetNames()).toEqual(["Summary"]);
    expect(screen.getByText("Saved draft")).toBeVisible();
    await click(page, "Redo");
    expect(sheetNames()).toEqual(["Summary", "Sheet 1"]);
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });

  it("withdraws the saved notice once the saved edit is undone", async () => {
    const { template, page } = await open();
    await click(page, "Add worksheet");
    await saveDraft(page, template);
    expect(screen.getByText("New draft version saved.")).toBeVisible();
    await click(page, "Undo");
    expect(screen.getByText("Unsaved changes")).toBeVisible();
    expect(screen.queryByText("New draft version saved.")).not.toBeInTheDocument();
  });

  it("lets the row and column be emptied and typed again", async () => {
    const { page } = await open();
    for (const [label, typed] of [
      ["Go to row", "12"],
      ["Go to column", "3"],
    ]) {
      const field = screen.getByLabelText(label);
      await page.user.type(field, "{Backspace}");
      expect(field).toHaveValue("");
      await page.user.type(field, typed);
      expect(field).toHaveValue(typed);
      await page.user.type(field, "{Backspace}{Backspace}");
      expect(field).toHaveValue("");
      await page.user.tab();
      // An unfinished number falls back to the cell last reached.
      expect(field).toHaveValue(typed[0]);
    }
  });

  it("saves each draft against the version it was based on", async () => {
    const { template, page } = await open();
    await click(page, "Add worksheet");
    await saveDraft(page, template);
    await click(page, "Add worksheet");
    await saveDraft(page, template);
    expect(lastSent(page, "templates/save")).toMatchObject({
      input: { templateId: uuid(1), expectedLatestVersionId: uuid(102), sourceArtifactId: null },
    });
    expect(template.versions).toHaveLength(3);
  });

  it.each([
    ["another user saved first", () => refused()],
    ["the server does not confirm a new version", () => ({ id: uuid(101) })],
  ])("keeps the edits when %s", async (_what, answer) => {
    const { page } = await open();
    page.api.post("/api/report-builder/templates/save", answer);
    await click(page, "Add worksheet");
    await click(page, "Save draft");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Draft was not confirmed saved/);
    expect(sheetNames()).toEqual(["Summary", "Sheet 1"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    expect(sentCount(page, "templates/save")).toBe(1);
  });
});
