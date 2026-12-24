/** Report Builder pilot page: access, the template list, creating, importing and choosing a version. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ReportBuilderPilotPage from "@/pages/ReportBuilderPilotPage";
import { resetCsrfToken } from "@/lib/queryClient";
import { blankTemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { renderPage, respond } from "../pageHarness";
import { definitionWith, titleLabel, STAMP, uuid } from "./reportFixtures";
import {
  click,
  lastSent,
  openEditor,
  openPilot,
  saveDraft,
  refused,
  sentCount,
  settled,
  storedTemplate,
  type StoredTemplate,
} from "./reportBuilderWorld";

const FAILURE = /Report Builder request failed or pilot access is unavailable/;
const rent = () => storedTemplate(1, definitionWith([titleLabel]));
const xlsx = (name = "Rent.xlsx", content = "PK workbook") => new File([content], name);

async function openWorkspace(templates: StoredTemplate[], options = {}) {
  const page = openPilot(templates, options);
  await click(page, "Open authorized workspace");
  await screen.findByLabelText("Report template name");
  await settled();
  return page;
}

describe("Report Builder pilot page", () => {
  it("is closed to roles outside the pilot and asks the server for nothing", () => {
    const page = renderPage(<ReportBuilderPilotPage actorId="test-user" />, { role: "Accountant" });
    expect(screen.getByText("Report Builder pilot unavailable.")).toBeVisible();
    expect(page.writes()).toEqual([]);
  });

  it("says so when access is refused, and opens once the server allows it", async () => {
    let allowed = false;
    const page = openPilot([rent()], {
      api: (api) =>
        api.post("/api/report-builder/catalog", () =>
          allowed
            ? { companies: [], sources: [], validatedOutputEnabled: false }
            : respond(404, { code: "REPORT_BUILDER_UNAVAILABLE" })
        ),
    });
    await click(page, "Open authorized workspace");
    expect(await screen.findByRole("alert")).toHaveTextContent(FAILURE);
    allowed = true;
    await click(page, "Open authorized workspace");
    expect(await screen.findByText("Monthly rent · Active")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a blank template under the trimmed name and opens it", async () => {
    const page = await openWorkspace([]);
    expect(screen.getByRole("button", { name: "Create blank template" })).toBeDisabled();
    await page.user.type(screen.getByLabelText("Report template name"), "  Cash position ");
    await click(page, "Create blank template");
    expect(await screen.findByRole("heading", { name: "Cash position" })).toBeVisible();
    expect(lastSent(page, "templates/create")).toEqual({ input: { name: "Cash position" } });
    expect(screen.queryByText("Private imported workbook inspection")).not.toBeInTheDocument();
  });

  it("archives only after confirmation, with the revision that was listed, and can restore", async () => {
    const page = await openWorkspace([rent()]);
    await click(page, "Archive");
    await click(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(sentCount(page, "templates/archive")).toBe(0);
    await click(page, "Archive");
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByText("Monthly rent · Active")).not.toBeInTheDocument());
    expect(lastSent(page, "templates/archive")).toEqual({
      input: { templateId: uuid(1), expectedUpdatedAt: STAMP, archived: true },
    });
    await page.user.click(screen.getByRole("checkbox", { name: "Archived templates" }));
    expect(await screen.findByText("Monthly rent · Archived")).toBeVisible();
    await click(page, "Restore");
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByText("Monthly rent · Archived")).not.toBeInTheDocument());
    expect(lastSent(page, "templates/archive")).toMatchObject({ input: { archived: false } });
  });

  it("pages through more than fifty templates and returns to the first page on refresh", async () => {
    const many = Array.from({ length: 51 }, (_, i) =>
      storedTemplate(i + 1, blankTemplateDefinition(), { name: "Report " + (i + 1) })
    );
    const page = await openWorkspace(many);
    expect(screen.queryByText("Report 51 · Active")).not.toBeInTheDocument();
    await click(page, "Next templates");
    expect(await screen.findByText("Report 51 · Active")).toBeVisible();
    expect(lastSent(page, "templates/list")).toEqual({ input: { archived: false, after: uuid(50), limit: 50 } });
    await settled();
    expect(screen.queryByRole("button", { name: "Next templates" })).not.toBeInTheDocument();
    await click(page, "Refresh templates");
    expect(await screen.findByText("Report 1 · Active")).toBeVisible();
  });
});

describe("importing an Excel template", () => {
  const imported = () => {
    const definition = definitionWith([{ key: "area1", kind: "pending", anchor: { row: 1, column: 1 }, label: "A1" }], {
      origin: "imported",
      importReview: "pending",
    });
    return storedTemplate(7, definition, { name: "Rent", sourceArtifactId: uuid(700) });
  };
  async function choose(file: File, answer: () => ReturnType<typeof respond> | object) {
    const page = await openWorkspace([imported()], {
      api: (api: { post: (path: string, handler: typeof answer) => unknown }) =>
        api.post("/api/report-builder/templates/import", answer),
    });
    await page.user.type(screen.getByLabelText("Report template name"), "Rent");
    fireEvent.change(screen.getByLabelText("Excel template"), { target: { files: [file] } });
    await click(page, "Import Excel template");
    return page;
  }

  it("sends the file bytes with the name, the CSRF token and the active company, then shows the inspection", async () => {
    const page = await choose(xlsx(), () => ({
      template: { id: uuid(7) },
      version: { id: uuid(701) },
      inspection: { sheets: [{ name: "Rent", formulas: 3 }] },
    }));
    expect(await screen.findByText(/"formulas": 3/)).toBeInTheDocument();
    const [call] = page.api.callsTo("POST", "/api/report-builder/templates/import");
    expect(call.query.get("name")).toBe("Rent");
    expect(call.body).toBeInstanceOf(File);
    expect(call.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(call.headers.get("X-CSRF-Token")).toBe("test-csrf-token");
    expect(call.headers.get("X-Expected-Company-Id")).toBe("1");
    expect(screen.getByText(/Imported layout · review pending/)).toBeVisible();
  });

  it.each([
    ["another file type", xlsx("Rent.xls")],
    ["an empty workbook", xlsx("Rent.xlsx", "")],
  ])("refuses %s without uploading it", async (_what, file) => {
    const page = await choose(file, () => ({}));
    expect(await screen.findByText(FAILURE)).toBeVisible();
    expect(sentCount(page, "templates/import")).toBe(0);
  });

  it("keeps the name and the file when the server refuses the workbook", async () => {
    await choose(xlsx(), () => refused(400, "UNSUPPORTED_WORKBOOK"));
    expect(await screen.findByText(FAILURE)).toBeVisible();
    expect(screen.getByLabelText("Report template name")).toHaveValue("Rent");
    expect(screen.getByRole("button", { name: "Import Excel template" })).toBeEnabled();
  });

  it("does not upload when no security token can be obtained", async () => {
    const page = await openWorkspace([]);
    resetCsrfToken();
    page.api.get("/api/csrf-token", respond(500, null));
    await page.user.type(screen.getByLabelText("Report template name"), "Rent");
    fireEvent.change(screen.getByLabelText("Excel template"), { target: { files: [xlsx()] } });
    await click(page, "Import Excel template");
    expect(await screen.findByText(FAILURE)).toBeVisible();
    expect(sentCount(page, "templates/import")).toBe(0);
  });
});

describe("opening a template", () => {
  const twoVersions = () => {
    const template = rent();
    template.versions.push({
      id: uuid(102),
      versionNo: 2,
      state: "draft",
      definition: definitionWith([{ ...titleLabel, text: "Second" }]),
    });
    return template;
  };

  it("opens the newest version and makes an older one read only", async () => {
    const page = await openEditor(twoVersions());
    const versions = screen.getByLabelText("Template version");
    expect(
      within(versions)
        .getAllByRole("option")
        .map((o) => o.textContent)
    ).toEqual(["Version 2 · draft", "Version 1 · draft"]);
    expect(screen.getByRole("button", { name: "Add label" })).toBeEnabled();
    fireEvent.change(versions, { target: { value: uuid(101) } });
    await click(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(versions).toHaveValue(uuid(102));
    fireEvent.change(versions, { target: { value: uuid(101) } });
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await screen.findByText("Read only")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add label" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "A1 title" })).toHaveTextContent("Rent roll");
  });

  it("ignores the answer of a save that arrives after another version was opened", async () => {
    const template = twoVersions();
    let finishSave: () => void = () => undefined;
    const page = await openEditor(template, {
      api: (api) =>
        api.post("/api/report-builder/templates/save", async () => {
          await new Promise<void>((resolve) => (finishSave = resolve));
          return {
            companyId: 1,
            id: uuid(103),
            templateId: uuid(1),
            versionNo: 3,
            state: "draft",
            definitionVersion: 1,
            createdBy: "test-user",
            createdAt: STAMP,
            publishedAt: null,
          };
        }),
    });
    await click(page, "Add worksheet");
    await click(page, "Save draft");
    const versions = screen.getByLabelText("Template version");
    fireEvent.change(versions, { target: { value: uuid(101) } });
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(versions).toHaveValue(uuid(101)));
    await settled();
    finishSave();
    expect(await screen.findByRole("option", { name: "Version 3 · draft" })).toBeInTheDocument();
    expect(versions).toHaveValue(uuid(101));
  });

  it("treats a saved draft as the open version, which is not published", async () => {
    const template = rent();
    template.versions[0].state = "published";
    const page = await openEditor(template);
    const versions = screen.getByLabelText("Template version");
    expect(screen.getByRole("button", { name: "Generate validated report" })).toBeInTheDocument();
    await click(page, "Add worksheet");
    await saveDraft(page, template);
    expect(versions).toHaveValue(uuid(102));
    expect(screen.getByRole("option", { name: "Version 2 · draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate validated report" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Schedule name")).not.toBeInTheDocument();
    // Saving does not restart the editor: the step before it can still be undone.
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
    fireEvent.change(versions, { target: { value: uuid(101) } });
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await screen.findByText("Read only")).toBeVisible();
    expect(versions).toHaveValue(uuid(101));
    expect(screen.queryByRole("button", { name: "Sheet 1" })).not.toBeInTheDocument();
  });

  it("goes back to the list only after confirming that edits are discarded", async () => {
    const page = await openEditor(rent());
    await click(page, "Back to templates");
    await click(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(screen.getByRole("region", { name: "Report layout editor" })).toBeVisible();
    await click(page, "Back to templates");
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await screen.findByText("Monthly rent · Active")).toBeVisible();
  });

  it.each([
    ["has no version", { template: {}, items: [], next: null }, {}],
    [
      "answers for another template",
      { template: {}, items: [{ id: uuid(101), versionNo: 1, state: "draft" }], next: null },
      { template: { id: uuid(9), name: "Other" }, version: { id: uuid(101) } },
    ],
  ])("does not open a template that %s", async (_what, versions, read) => {
    const page = await openWorkspace([rent()]);
    page.api.post("/api/report-builder/templates/versions", versions);
    page.api.post("/api/report-builder/templates/read", read);
    await click(page, "Open");
    expect(await screen.findByText(FAILURE)).toBeVisible();
    expect(screen.queryByRole("region", { name: "Report layout editor" })).not.toBeInTheDocument();
  });
});
