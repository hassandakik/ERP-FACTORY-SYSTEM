/** Imported workbooks: reviewing each section's original style sample before the report can be published. */
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { contractsTable, definitionWith, titleLabel, uuid } from "./reportFixtures";
import {
  click,
  group,
  lastSent,
  openEditor,
  saveDraft,
  set,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const total = {
  operation: "sum",
  targetField: "rentalAmount",
  unit: { kind: "currency", code: "EUR", currencyField: "currency" },
};
async function open(sections: unknown[], formatting?: object) {
  const definition = definitionWith([], {
    origin: "imported",
    importReview: "pending",
    worksheets: [{ key: "sheet1", name: "Summary", sections, formatting }],
  });
  const template = storedTemplate(1, definition, { sourceArtifactId: uuid(700) });
  return { template, page: await openEditor(template) };
}
const panel = () => group("Original Excel mapping review");
const select = (page: PilotPage, cell: string) => page.user.click(screen.getByRole("button", { name: cell }));
const review = (page: PilotPage) =>
  page.user.click(within(panel()).getByRole("checkbox", { name: /I reviewed omitted formulas/ }));
const save = (page: PilotPage) => click(page, "Save original style sample", panel());
const alert = () => within(panel()).getByRole("alert");

describe("original Excel mapping review", () => {
  it("records a label's sample, then completes the review after confirmation", async () => {
    const { template, page } = await open([titleLabel]);
    expect(within(panel()).getByText("Summary: 1 section(s) awaiting mapping or style review")).toBeVisible();
    expect(within(panel()).getByRole("button", { name: "Complete mapping review" })).toBeDisabled();
    await select(page, "A1 title");
    set(panel(), "Original worksheet name", "Rent 2025");
    set(panel(), "First original column number", "2");
    await review(page);
    await save(page);
    expect(alert()).toHaveTextContent("Complete the required sample rows");
    set(panel(), "Label or formula sample row", "4");
    expect(within(panel()).getByRole("button", { name: "Save original style sample" })).toBeDisabled();
    await review(page);
    await save(page);
    expect(within(panel()).getByText("Summary: 0 section(s) awaiting mapping or style review")).toBeVisible();
    await click(page, "Complete mapping review", panel());
    await click(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(screen.queryByText(/Mapping reviewed/)).not.toBeInTheDocument();
    await click(page, "Complete mapping review", panel());
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await screen.findByText(/Mapping reviewed\. Save and generate/)).toBeVisible();
    expect(screen.getByText(/Imported layout · reviewed/)).toBeVisible();
    const saved = await saveDraft(page, template);
    expect(saved.importReview).toBe("reviewed");
    expect(saved.worksheets[0].formatting?.imported).toEqual({
      sourceSheet: "Rent 2025",
      reviewedOmissions: true,
      preserveSheetSettings: true,
      samples: [
        {
          sectionKey: "title",
          sourceColumn: 2,
          labelRow: 4,
          flattenSourceMerges: false,
          allowDefaultStyle: false,
        },
      ],
    });
    expect(lastSent(page, "templates/save")).toMatchObject({ input: { sourceArtifactId: uuid(700) } });
  });

  it("requires header, detail and footer rows and one original column per output column", async () => {
    const { template, page } = await open([{ ...contractsTable, totals: [total] }]);
    await select(page, "A3 contracts");
    set(panel(), /Optional original column numbers.*3 required/, "1,2");
    set(panel(), "Header row", "5");
    set(panel(), "Repeating detail rows (comma separated)", "6,7");
    await review(page);
    await save(page);
    expect(alert()).toHaveTextContent("Source column mapping must match output width");
    set(panel(), /Optional original column numbers/, "1,2,5");
    await review(page);
    await save(page);
    expect(alert()).toHaveTextContent("Complete the required sample rows");
    set(panel(), "Footer row", "9");
    set(panel(), "Empty row (optional)", "8");
    await page.user.click(within(panel()).getByRole("checkbox", { name: /flatten incompatible/ }));
    await page.user.click(within(panel()).getByRole("checkbox", { name: /Allow default style/ }));
    await review(page);
    await save(page);
    const saved = await saveDraft(page, template);
    expect(saved.worksheets[0].formatting?.imported?.samples).toEqual([
      {
        sectionKey: "contracts",
        sourceColumn: 1,
        sourceColumns: [1, 2, 5],
        headerRow: 5,
        detailRows: [6, 7],
        footerRow: 9,
        emptyRow: 8,
        flattenSourceMerges: true,
        allowDefaultStyle: true,
      },
    ]);
  });

  it("explains rows that are not numbers in plain words", async () => {
    const { page } = await open([contractsTable]);
    await select(page, "A3 contracts");
    set(panel(), "Header row", "5");
    set(panel(), "Repeating detail rows (comma separated)", "six");
    await review(page);
    await save(page);
    expect(alert()).toHaveTextContent(/expected number/);
    expect(alert()).not.toHaveTextContent(/[{[]/);
  });

  it("keeps the other sections' samples and refuses to move them to another original sheet", async () => {
    const samples = [
      { sectionKey: "title", sourceColumn: 1, labelRow: 1 },
      { sectionKey: "contracts", sourceColumn: 1, sourceColumns: [1, 2, 3], headerRow: 2, detailRows: [3] },
    ];
    const formatting = { imported: { sourceSheet: "Old", reviewedOmissions: true, samples } };
    const { template, page } = await open([titleLabel, contractsTable], formatting);
    await select(page, "A3 contracts");
    expect(within(panel()).getByLabelText(/Optional original column numbers/)).toHaveValue("1,2,3");
    set(panel(), "Original worksheet name", "New");
    await review(page);
    await save(page);
    expect(alert()).toHaveTextContent(/Changing the source sheet requires reviewing all samples/);
    set(panel(), "Original worksheet name", "Old");
    set(panel(), "Header row", "4");
    await review(page);
    await save(page);
    const saved = await saveDraft(page, template);
    expect(saved.worksheets[0].formatting?.imported?.samples).toMatchObject([
      { sectionKey: "title", labelRow: 1 },
      { sectionKey: "contracts", headerRow: 4, detailRows: [3] },
    ]);
  });

  it("samples a financial analysis over all of its columns", async () => {
    const analysis = {
      key: "cash",
      kind: "financial",
      anchor: { row: 1, column: 1 },
      financial: {
        groups: [{ key: "group1", label: "Cash", bindingKey: "source1" }],
        columns: ["label", "companyId", "rowType", "closing"].map((field) => ({ field, header: field })),
      },
    };
    const { page } = await open([analysis]);
    await select(page, "A1 cash");
    expect(within(panel()).getByLabelText(/\(4 required\)/)).toBeVisible();
    set(panel(), "Header row", "1");
    set(panel(), "Repeating detail rows (comma separated)", "2");
    await review(page);
    await save(page);
    expect(within(panel()).getByText(/Summary: 0 section/)).toBeVisible();
  });
});
