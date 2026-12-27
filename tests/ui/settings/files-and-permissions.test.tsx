/** File previews and uploads, the Excel appearance editor, and the staged role permission editor. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ExcelAppearanceSettingsTab } from "@/pages/settings/ExcelAppearanceSettingsTab";
import { FileStorageTab } from "@/pages/settings/FileStorageTab";
import { PermissionChangeAudit } from "@/pages/settings/PermissionChangeAudit";
import { RolePermissionMatrix } from "@/pages/settings/RolePermissionMatrix";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { buildSession } from "../pageHarnessSession";
import { captureDownloads, sheetRows, workbookFile } from "./workbooks";

afterEach(() => vi.restoreAllMocks());

const stored = (id: number, fileName: string, fileType: string, more = {}) => ({
  id,
  folderId: null,
  fileName,
  displayName: null,
  fileType,
  fileSize: 500,
  description: null,
  uploadedBy: null,
  uploadedAt: "2026-02-01T00:00:00Z",
  ...more,
});
const files = [
  stored(1, "lease.pdf", "application/pdf", { displayName: "Lease 2026", fileSize: 2048 }),
  stored(2, "photo.png", "image/png", { fileSize: 3 * 1024 * 1024 }),
  stored(3, "prices.csv", "application/octet-stream"),
  stored(4, "notes.txt", "text/plain"),
  stored(5, "stock.xlsx", "application/vnd.ms-excel"),
  stored(6, "letter.docx", "application/msword"),
];

function openFiles(options: RenderPageOptions = {}) {
  return renderPage(<FileStorageTab />, {
    ...options,
    api: (api) => {
      api.get("/api/file-folders", [
        { id: 3, name: "Contracts" },
        { id: 4, name: "Archive" },
      ]);
      api.get("/api/files", [...files, stored(7, "deed.pdf", "application/pdf", { folderId: 3 })]);
      options.api?.(api);
    },
  });
}
const raw = (body: BodyInit) => () => new Response(body);

describe("file previews", () => {
  it.each([
    [1, "%PDF", "preview-pdf"],
    [2, "png", "preview-image"],
    [3, 'name,note\r\n"Bolt, M8",ok\r\n', "preview-table"],
    [4, "Remember the milk", "preview-text"],
  ])("shows file %s in the page", async (id, body, testId) => {
    captureDownloads();
    const page = openFiles({ api: (api) => api.get(`/api/files/${id}/preview`, raw(body)) });
    await page.user.click(await screen.findByTestId(`button-view-${id}`));
    const shown = await screen.findByTestId(testId);
    if (id === 3) expect(within(shown).getByText("Bolt, M8")).toBeInTheDocument();
    if (id === 4) expect(shown).toHaveTextContent("Remember the milk");
    await page.user.click(screen.getByTestId("button-preview-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the calculated values of a workbook", async () => {
    const book = await workbookFile([
      ["Item", "Total"],
      ["Bolt", { formula: "1+1", result: 2 }],
    ]);
    const bytes = await book.arrayBuffer();
    const page = openFiles({ api: (api) => api.get("/api/files/5/preview", raw(bytes)) });
    await page.user.click(await screen.findByTestId("button-view-5"));
    const table = await screen.findByTestId("preview-table");
    expect(within(table).getByText("2")).toBeInTheDocument();
    expect(table).not.toHaveTextContent("[object Object]");
  });

  it("explains what cannot be previewed", async () => {
    const page = openFiles({
      api: (api) => {
        api.get("/api/files/5/preview", raw("not a workbook"));
        api.get("/api/files/6/preview", raw("doc"));
        api.get("/api/files/4/preview", respond(500, {}));
        api.get("/api/files/3/preview", raw(""));
      },
    });
    for (const [id, text] of [
      [5, "Preview not available for this file type."],
      [6, "Preview not available for this file type."],
      [4, "Could not load preview."],
      [3, "No data to preview."],
    ] as const) {
      await page.user.click(await screen.findByTestId(`button-view-${id}`));
      expect(await screen.findByText(text)).toBeInTheDocument();
      await page.user.click(screen.getByTestId("button-preview-close"));
    }
  });

  it("does not reopen a preview that was closed while it loaded", async () => {
    let answer: (response: Response) => void = () => undefined;
    const page = openFiles({
      api: (api) => api.get("/api/files/4/preview", () => new Promise<Response>((resolve) => (answer = resolve))),
    });
    await page.user.click(await screen.findByTestId("button-view-4"));
    await page.user.click(await screen.findByTestId("button-preview-close"));
    await act(async () => {
      answer(new Response("late"));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("file storage", () => {
  it("downloads under the visible name, with the original extension", async () => {
    const downloads = captureDownloads();
    let fail = false;
    const page = openFiles({
      api: (api) => api.get("/api/files/1/download", () => (fail ? respond(500, {}) : new Response("x"))),
    });
    await page.user.click(await screen.findByTestId("button-download-1"));
    await waitFor(() => expect(downloads.map((file) => file.name)).toEqual(["Lease 2026.pdf"]));
    fail = true;
    await page.user.click(screen.getByTestId("button-download-1"));
    expect(await screen.findByText("Download failed")).toBeInTheDocument();
  });

  it("uploads into the open folder, and lets the same file be chosen again after a failure", async () => {
    let answer: unknown = respond(413, { message: "File is too large" });
    const page = openFiles({ api: (api) => api.post("/api/files/upload", () => answer) });
    await page.user.click(await screen.findByTestId("button-folder-3"));
    expect(screen.getByText("deed.pdf")).toBeInTheDocument();
    const picker = screen.getByTestId<HTMLInputElement>("input-file-picker");
    await page.user.upload(picker, new File(["x"], "scan.pdf", { type: "application/pdf" }));
    expect(await screen.findByText(/File is too large/)).toBeInTheDocument();
    expect(picker.files).toHaveLength(0);
    answer = {};
    await page.user.upload(picker, new File(["x"], "scan.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("File uploaded")).toBeInTheDocument();
    const [, form] = page.sent("POST", "/api/files/upload");
    expect(form).toBeInstanceOf(FormData);
    if (form instanceof FormData) expect(form.get("folderId")).toBe("3");
  });

  it("creates, renames and refuses to delete a folder that still has files", async () => {
    const page = openFiles({
      api: (api) => {
        api.post("/api/file-folders", respond(400, { message: "Name already used" }));
        api.patch("/api/file-folders/4", {});
        api.delete("/api/file-folders/4", respond(409, { message: "Folder is in use" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-new-folder"));
    await page.user.type(screen.getByTestId("input-new-folder-name"), " Contracts {Enter}");
    expect(await screen.findByText(/Name already used/)).toBeInTheDocument();
    page.api.post("/api/file-folders", {});
    await page.user.click(screen.getByTestId("button-create-folder-confirm"));
    expect(await screen.findByText("Folder created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/file-folders")).toEqual([{ name: "Contracts" }, { name: "Contracts" }]);
    await page.user.click(screen.getByRole("button", { name: "Rename folder Archive" }));
    const name = await screen.findByTestId("input-rename-folder");
    await page.user.clear(name);
    await page.user.type(name, "Old");
    await page.user.click(screen.getByTestId("button-rename-folder-confirm"));
    expect(await screen.findByText("Folder renamed")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Delete folder Contracts" }));
    expect(await screen.findByText(/This folder still has files/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-confirm-delete-folder")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByRole("button", { name: "Delete folder Archive" }));
    await page.user.click(await screen.findByTestId("button-confirm-delete-folder"));
    expect(await screen.findByText(/Folder is in use/)).toBeInTheDocument();
  });

  it("searches the folder and deletes a file", async () => {
    const page = openFiles({ api: (api) => api.delete("/api/files/4", {}) });
    await page.user.type(await screen.findByTestId("input-file-search"), "notes");
    await waitFor(() => expect(screen.queryByTestId("row-file-2")).toBeNull());
    await page.user.click(screen.getByTestId("button-delete-file-4"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-file"));
    expect(await screen.findByText("File deleted")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-file-search"), "zzz");
    expect(await screen.findByText("No files match your search.")).toBeInTheDocument();
  });
});

describe("Excel appearance", () => {
  const APPEARANCE = "/api/excel-export/appearance";
  const open = (options: RenderPageOptions = {}) =>
    renderPage(<ExcelAppearanceSettingsTab company={{ id: 1, name: "GC" }} />, {
      ...options,
      api: (api) => {
        api.get(APPEARANCE, { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "GC" });
        options.api?.(api);
      },
    });

  it("saves the edited look, keeping it when the server refuses", async () => {
    let refuse = true;
    const page = open({
      api: (api) =>
        api.put(APPEARANCE, ({ body }) => (refuse ? respond(400, { message: "Too dark" }) : { appearance: body })),
    });
    const brand = await screen.findByLabelText(/brand name/i);
    await page.user.clear(brand);
    await page.user.type(brand, "Acme");
    await page.user.click(document.getElementById("excel-showExportDate") ?? brand);
    await page.user.click(document.getElementById("excel-preset") ?? brand);
    await page.user.click((await screen.findAllByRole("option"))[1]);
    const save = screen.getByRole("button", { name: /^save/i });
    await page.user.click(save);
    expect(await screen.findByText("Too dark")).toBeInTheDocument();
    expect(brand).toHaveValue("Acme");
    refuse = false;
    await page.user.click(save);
    await waitFor(() => expect(page.sent("PUT", APPEARANCE)).toHaveLength(2));
    expect(page.sent("PUT", APPEARANCE)[1]).toMatchObject({
      brandName: "Acme",
      preset: "slate",
      accentColor: "#334155",
      showExportDate: !DEFAULT_EXCEL_APPEARANCE_SETTINGS.showExportDate,
    });
  });

  it("takes a small logo, refuses a large one, and downloads a sample workbook", async () => {
    const downloads = captureDownloads();
    const page = open();
    const input = await screen.findByLabelText(/^logo/i);
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array(140_000)], "big.png", { type: "image/png" })] },
    });
    expect(screen.queryByRole("img")).toBeNull();
    const png = Uint8Array.from(
      atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="),
      (c) => c.charCodeAt(0)
    );
    fireEvent.change(input, { target: { files: [new File([png], "logo.png", { type: "image/png" })] } });
    const remove = await screen.findByRole("button", { name: /remove logo/i });
    await page.user.click(remove);
    expect(screen.queryByRole("button", { name: /remove logo/i })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /download/i }));
    await waitFor(() => expect(downloads.map((file) => file.name)).toEqual(["dakzo-excel-appearance-preview.xlsx"]));
    expect((await sheetRows(downloads[0].blob)).flat()).toContain("HMD10001");
  });

  it("offers a retry when the settings cannot be read, and needs a company", async () => {
    let refuse = true;
    const page = open({
      api: (api) =>
        api.get(APPEARANCE, () => (refuse ? respond(500, {}) : { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    refuse = false;
    await page.user.click(retry);
    expect(await screen.findByLabelText(/brand name/i)).toBeInTheDocument();
    page.unmount();
    renderPage(<ExcelAppearanceSettingsTab company={null} />);
    expect(screen.queryByLabelText(/brand name/i)).toBeNull();
  });
});

describe("staged role permissions", () => {
  const ROLES = "/api/permissions-v2/roles";
  const SAVE = "/api/permissions-v2/role-rules";
  const open = (options: RenderPageOptions = {}) => {
    const page = renderPage(<RolePermissionMatrix />, {
      role: "Developer",
      ...options,
      api: (api) => {
        const companyId = () => buildSession().company.id;
        api.get("/api/permissions-v2/catalog", () => ({
          companyId: companyId(),
          editableRoles: ["Manager", "User"],
          mode: "shadow",
          enforced: false,
        }));
        api.get(ROLES, () => ({
          companyId: companyId(),
          revision: 4,
          mode: "shadow",
          enforced: false,
          rules: [],
          impactCounts: { Manager: 3 },
        }));
        options.api?.(api);
      },
    });
    return page;
  };

  it("stages, previews and saves a batch with a reason", async () => {
    let refuse = true;
    const page = open({
      api: (api) =>
        api.put(SAVE, () =>
          refuse ? respond(409, { message: "Revision moved" }) : { revision: 5, applied: 1, mode: "shadow" }
        ),
    });
    await page.user.type(await screen.findByLabelText("Search resources"), "erp.");
    const [first] = await screen.findAllByRole<HTMLSelectElement>("combobox", { name: /^erp\..* view decision$/ });
    const stage = async () => {
      const cell = screen.getByRole("combobox", { name: first.getAttribute("aria-label") ?? "" });
      await page.user.selectOptions(cell, "deny");
      await page.user.type(screen.getByLabelText(/^Reason for permission change/), "Quarterly access review");
      await page.user.click(screen.getByRole("button", { name: "Review 1 changes" }));
      return within(await screen.findByRole("dialog"));
    };
    let dialog = await stage();
    expect(dialog.getByText(/inherit → deny/)).toBeInTheDocument();
    expect(dialog.getByText(/^3 company users/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: /Save shadow rules/ }));
    expect(await screen.findByText(/^Save failed: .*Revision moved/)).toBeInTheDocument();
    refuse = false;
    dialog = within(
      await (async () => {
        await page.user.click(screen.getByRole("button", { name: "Review 1 changes" }));
        return screen.findByRole("dialog");
      })()
    );
    await page.user.click(dialog.getByRole("button", { name: /Save shadow rules/ }));
    expect(await screen.findByText(/^Saved 1 shadow rules at revision 5/)).toBeInTheDocument();
    expect(page.sent("PUT", SAVE).at(-1)).toMatchObject({
      roleKey: "Manager",
      expectedRevision: 4,
      reason: "Quarterly access review",
      changes: [{ action: "view", decision: "deny" }],
    });
  });

  it("caps a batch at 100, resets it, and never allows system resources in bulk", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Deny visible" }));
    expect(await screen.findByText("Too many changes: save at most 100 per batch.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Reset/ }));
    expect(screen.getByRole("button", { name: "Review 0 changes" })).toBeDisabled();
    await page.user.click(screen.getByLabelText("Module"));
    await page.user.click(await screen.findByRole("option", { name: "System" }));
    await page.user.click(screen.getByRole("button", { name: "Allow safe visible" }));
    expect(screen.getByRole("button", { name: "Review 0 changes" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Inherit visible" }));
    await page.user.type(screen.getByLabelText("Search resources"), "zzzz");
    expect(screen.getByText("No matching resources")).toBeInTheDocument();
  });

  it("refuses to edit another company's rules", async () => {
    open({
      api: (api) =>
        api.get(ROLES, { companyId: 999, revision: 1, mode: "shadow", enforced: false, rules: [], impactCounts: {} }),
    });
    expect(await screen.findByText(/^Active company mismatch/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deny visible" })).toBeNull();
  });

  it("explains missing storage", async () => {
    open({ api: (api) => api.get(ROLES, respond(503, {})) });
    expect(await screen.findByText(/^Shadow policy storage unavailable \(HTTP 503\)/)).toBeInTheDocument();
  });
});

describe("permission change history", () => {
  const AUDIT = "/api/permissions-v2/audit";
  it("finds a change by who made it and shows the difference", async () => {
    const record = { subjectType: "role", createdAt: "2026-05-01T08:00:00Z" };
    const page = renderPage(<PermissionChangeAudit />, {
      api: (api) =>
        api.get(AUDIT, () => ({
          companyId: buildSession().company.id,
          records: [
            {
              ...record,
              revision: 2,
              actorId: "maya",
              subjectKey: "Manager",
              reason: "Review",
              beforeRules: [],
              afterRules: [{ resource: "erp.sales", action: "view", decision: "deny" }],
            },
            {
              ...record,
              revision: 1,
              actorId: "omar",
              subjectKey: "User",
              reason: "Setup",
              beforeRules: null,
              afterRules: null,
            },
          ],
        })),
    });
    await page.user.click(await screen.findByRole("button", { name: "View 0 changes" }));
    expect(screen.getByText("No rule delta recorded.")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Filter permission audit"), "MAYA");
    expect(screen.queryByText("Setup")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "View 1 changes" }));
    expect(screen.getByText("erp.sales:view")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Filter permission audit"), "zz");
    expect(screen.getByText("No staged permission changes match this filter.")).toBeInTheDocument();
  });

  it("warns when the answer is for another company, or missing", async () => {
    let answer: unknown = { companyId: 999, records: [] };
    const page = renderPage(<PermissionChangeAudit />, { api: (api) => api.get(AUDIT, () => answer) });
    expect(await screen.findByText(/^Company context changed/)).toBeInTheDocument();
    answer = respond(500, {});
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText(/^Audit records unavailable \(HTTP 500\)/)).toBeInTheDocument();
  });
});
