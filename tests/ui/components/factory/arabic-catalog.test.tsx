/**
 * Arabic product names: the workbook import that must be previewed before it is applied,
 * and the Arabic fields added to the product editor.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BaleProductArabicEditBridge } from "@/components/BaleProductArabicEditBridge";
import { FactoryArabicTranslationActions } from "@/components/FactoryArabicTranslationActions";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { spreadsheet } from "../spreadsheets";

const IMPORT = "/api/factory/bale-products/arabic-import";

const PREVIEW = {
  totalRows: 3,
  matchedProducts: 2,
  unchangedRows: 0,
  rowsToApply: 2,
  productsToUpdate: 2,
  categoriesToUpdate: 1,
  unknownArticleCodes: ["X-9"],
  duplicateArticleCodes: [],
  ambiguousArticleCodes: [],
  blankOrInvalidArabicNames: 0,
  categoryConflicts: 0,
  blocked: false,
  previewToken: "token-1",
  rows: [
    { rowNumber: 2, articleCode: "A-1", status: "update", reasons: [] },
    { rowNumber: 4, articleCode: "X-9", status: "unknown", reasons: ["Article code not found"] },
  ],
};

let saved: string[];

beforeEach(() => {
  saved = [];
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:workbook");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
});

afterEach(() => vi.restoreAllMocks());

function actions(options: RenderPageOptions = {}) {
  return renderPage(<FactoryArabicTranslationActions />, { appMode: "factory", role: "Company Owner", ...options });
}

async function chooseWorkbook(page: ReturnType<typeof actions>) {
  await page.user.click(await screen.findByRole("button", { name: "Import Arabic Names" }));
  const file = await spreadsheet("arabic.xlsx", [{ "Article Code": "A-1", "Arabic Name": "قميص" }]);
  await page.user.upload(await screen.findByLabelText("Arabic translation workbook (.xlsx)"), file);
}

function forms(page: ReturnType<typeof actions>, path: string) {
  return page.sent("POST", path).map((body) => {
    if (!(body instanceof FormData)) throw new Error("expected a workbook upload");
    const file = body.get("file");
    return { file: file instanceof File ? file.name : null, mode: body.get("mode"), token: body.get("previewToken") };
  });
}

describe("Arabic names workbook", () => {
  it("previews, then applies exactly the previewed workbook", async () => {
    const page = actions({
      api: (api) => {
        api.post(`${IMPORT}/preview`, PREVIEW);
        api.post(`${IMPORT}/apply`, { changedProductIds: [1, 2], changedCategoryIds: [7] });
      },
    });
    await chooseWorkbook(page);
    const apply = screen.getByRole("button", { name: "Apply Arabic translations" });
    expect(apply).toBeDisabled();
    await page.user.click(screen.getByRole("combobox", { name: "Update mode" }));
    await page.user.click(await screen.findByRole("option", { name: "Replace existing Arabic names" }));
    await page.user.click(screen.getByRole("button", { name: "Preview" }));

    const summary = await screen.findByTestId("arabic-import-preview");
    expect(summary).toHaveTextContent("Rows to apply: 2");
    expect(summary).toHaveTextContent("Unknown article codes (1)");
    expect(within(summary).getByRole("row", { name: "4 X-9 unknown Article code not found" })).toBeInTheDocument();
    expect(page.sent("POST", `${IMPORT}/apply`)).toEqual([]);

    await page.user.click(apply);
    expect(await screen.findByText("2 products and 1 categories changed.")).toBeInTheDocument();
    expect(forms(page, `${IMPORT}/apply`)).toEqual([
      { file: "arabic.xlsx", mode: "replace-existing", token: "token-1" },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks for a new preview after the update mode changes", async () => {
    const page = actions({ api: (api) => api.post(`${IMPORT}/preview`, PREVIEW) });
    await chooseWorkbook(page);
    await page.user.click(screen.getByRole("button", { name: "Preview" }));
    await screen.findByTestId("arabic-import-preview");
    await page.user.click(screen.getByRole("combobox", { name: "Update mode" }));
    await page.user.click(await screen.findByRole("option", { name: "Replace existing Arabic names" }));
    expect(screen.queryByTestId("arabic-import-preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply Arabic translations" })).toBeDisabled();
  });

  it("blocks a workbook with conflicts and offers the rejected rows as a file", async () => {
    let broken = true;
    const page = actions({
      api: (api) => {
        api.post(`${IMPORT}/preview`, {
          ...PREVIEW,
          blocked: true,
          categoryConflicts: 2,
          duplicateArticleCodes: Array.from({ length: 23 }, (_, index) => `D-${index}`),
        });
        api.post(`${IMPORT}/errors`, () =>
          broken
            ? respond(500, { message: "Workbook expired" })
            : respond(200, "rows", { "Content-Disposition": 'attachment; filename="rejected.xlsx"' })
        );
      },
    });
    await chooseWorkbook(page);
    await page.user.click(screen.getByRole("button", { name: "Preview" }));
    const summary = await screen.findByTestId("arabic-import-preview");
    expect(summary).toHaveTextContent("… and 3 more");
    expect(summary).toHaveTextContent("2 categories have conflicting Arabic translations");
    expect(summary).toHaveTextContent("Apply is blocked until");
    expect(screen.getByRole("button", { name: "Apply Arabic translations" })).toBeDisabled();

    const download = screen.getByRole("button", { name: "Download error workbook" });
    await page.user.click(download);
    expect(await screen.findByText("Workbook expired")).toBeInTheDocument();
    broken = false;
    await page.user.click(download);
    await waitFor(() => expect(saved).toEqual(["rejected.xlsx"]));
  });

  it("shows the newer preview when the catalog changed before applying", async () => {
    const page = actions({
      api: (api) => {
        api.post(`${IMPORT}/preview`, PREVIEW);
        api.post(
          `${IMPORT}/apply`,
          respond(409, {
            message: "The catalog changed",
            preview: { ...PREVIEW, rowsToApply: 1, previewToken: "token-2" },
          })
        );
      },
    });
    await chooseWorkbook(page);
    await page.user.click(screen.getByRole("button", { name: "Preview" }));
    await screen.findByText("Rows to apply: 2");
    await page.user.click(screen.getByRole("button", { name: "Apply Arabic translations" }));
    expect(await screen.findByText("Import failed")).toBeInTheDocument();
    expect(screen.getByText("The catalog changed")).toBeInTheDocument();
    expect(await screen.findByText("Rows to apply: 1")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Apply Arabic translations" }));
    await waitFor(() =>
      expect(forms(page, `${IMPORT}/apply`).map((form) => form.token)).toEqual(["token-1", "token-2"])
    );
  });

  it("refuses another file type", async () => {
    const page = actions();
    await page.user.click(await screen.findByRole("button", { name: "Import Arabic Names" }));
    const input = await screen.findByLabelText("Arabic translation workbook (.xlsx)");
    fireEvent.change(input, { target: { files: [new File(["a,b"], "names.csv", { type: "text/csv" })] } });
    expect(await screen.findByText("Unsupported file")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview" })).toBeDisabled();
  });

  it("reports an unreadable workbook", async () => {
    const page = actions({ api: (api) => api.post(`${IMPORT}/preview`, respond(400, { message: "No sheet found" })) });
    await chooseWorkbook(page);
    await page.user.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText("No sheet found")).toBeInTheDocument();
  });

  it("exports the template, and hides everything from a role without access", async () => {
    let status = 500;
    const page = actions({
      api: (api) =>
        api.get("/api/factory/bale-products/arabic-template", () =>
          respond(status, status === 200 ? "rows" : { message: "Export is busy" })
        ),
    });
    const button = await screen.findByTestId("button-export-arabic-template");
    await page.user.click(button);
    expect(await screen.findByText("Export is busy")).toBeInTheDocument();
    status = 200;
    await waitFor(() => expect(button).toBeEnabled());
    await page.user.click(button);
    await waitFor(() => expect(saved).toEqual(["factory-arabic-names-template.xlsx"]));
    page.unmount();

    const denied = actions({
      api: (api) => {
        api.get(`${IMPORT}/capabilities/import`, respond(403, {}));
        api.get(`${IMPORT}/capabilities/export`, respond(403, {}));
      },
    });
    await waitFor(() => expect(denied.api.callsTo("GET", `${IMPORT}/capabilities/export`)).toHaveLength(1));
    expect(screen.queryByTestId("factory-arabic-actions")).not.toBeInTheDocument();
  });
});

function ProductEditor({ code, onSave }: { code: string; onSave: () => void }) {
  return (
    <>
      <BaleProductArabicEditBridge />
      <Dialog open>
        <DialogContent>
          <DialogTitle>Edit Product</DialogTitle>
          <DialogDescription>Change the product</DialogDescription>
          <label htmlFor="article">Article Code</label>
          <input id="article" defaultValue={code} />
          <div className="flex justify-end">
            <button type="button" onClick={onSave}>
              Save changes
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

describe("Arabic fields in the product editor", () => {
  const PRODUCTS = [{ id: 31, articleCode: "a-1", nameAr: "قميص", descriptionAr: null }];

  it("saves the Arabic texts first, then lets the editor save", async () => {
    const onSave = vi.fn();
    let refuse = true;
    const page = renderPage(<ProductEditor code="A-1" onSave={onSave} />, {
      role: "Company Owner",
      api: (api) => {
        api.get("/api/factory/bale-products", PRODUCTS);
        api.patch("/api/factory/bale-products/31", () =>
          refuse ? respond(400, { message: "Name is too long" }) : { id: 31 }
        );
      },
    });
    const name = await screen.findByLabelText("Product Name — Arabic");
    await waitFor(() => expect(name).toHaveValue("قميص"));
    await page.user.clear(name);
    await page.user.type(name, "قميص قطن");
    await page.user.type(screen.getByLabelText("Description — Arabic"), "وصف");
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Name is too long")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(page.sent("PATCH", "/api/factory/bale-products/31")).toEqual([
      { nameAr: "قميص قطن", descriptionAr: "وصف" },
      { nameAr: "قميص قطن", descriptionAr: "وصف" },
    ]);
  });

  it("leaves the editor alone for a product it does not know, and for view-only users", async () => {
    const onSave = vi.fn();
    const page = renderPage(<ProductEditor code="NEW-1" onSave={onSave} />, {
      role: "Company Owner",
      api: (api) => api.get("/api/factory/bale-products", PRODUCTS),
    });
    expect(await screen.findByLabelText("Product Name — Arabic")).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(page.writes()).toEqual([]);
    page.unmount();

    renderPage(<ProductEditor code="A-1" onSave={onSave} />, {
      role: "View Only",
      api: (api) => api.get("/api/factory/bale-products", PRODUCTS),
    });
    await screen.findByRole("button", { name: "Save changes" });
    expect(screen.queryByLabelText("Product Name — Arabic")).not.toBeInTheDocument();
  });
});
