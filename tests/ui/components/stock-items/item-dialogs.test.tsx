/** Editing a stock item from a report, and creating a factory bale product. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateBaleProductDialog } from "@/components/CreateBaleProductDialog";
import { StockItemEditDialog } from "@/components/StockItemEditDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ITEM = "/api/stock-items/9";
const item = {
  id: 9,
  code: "SH-1",
  name: "Shirts",
  barcode: null,
  uom: "Bale",
  stockGroupId: null,
  sellingPrice: "12.00",
  active: true,
};

function renderEdit(options: RenderPageOptions = {}) {
  const onOpenChange = vi.fn();
  const page = renderPage(<StockItemEditDialog open onOpenChange={onOpenChange} stockItemId={9} />, {
    ...options,
    api: (api) => {
      api.get(ITEM, item);
      api.get("/api/stock-groups", [{ id: 3, code: "CL", name: "Clothing" }]);
      options.api?.(api);
    },
  });
  return { page, onOpenChange };
}
const pickGroup = async (page: ReturnType<typeof renderPage>) => {
  await page.user.click(screen.getByLabelText("Stock Group *"));
  await page.user.click(await screen.findByRole("option", { name: "Clothing" }));
};

describe("Edit stock item", () => {
  it("requires a name and a stock group, then saves", async () => {
    const { page, onOpenChange } = renderEdit({ api: (api) => api.patch(ITEM, { ...item, stockGroupId: 3 }) });
    const name = await screen.findByLabelText("Name *");
    await waitFor(() => expect(name).toHaveValue("Shirts"));
    await page.user.clear(name);
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Validation Error")).toBeInTheDocument();
    await page.user.type(name, "Mixed Shirts ");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Please select a stock group before saving/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await pickGroup(page);
    await page.user.type(screen.getByLabelText("Barcode"), "600123");
    await page.user.click(screen.getByLabelText("Active"));
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Stock Item Updated")).toBeInTheDocument();
    expect(page.sent("PATCH", ITEM)).toEqual([
      expect.objectContaining({ name: "Mixed Shirts", barcode: "600123", stockGroupId: 3, active: false }),
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open when the server refuses the change", async () => {
    const { page, onOpenChange } = renderEdit({
      api: (api) => api.patch(ITEM, respond(409, { message: "Code already used" })),
    });
    await waitFor(() => expect(screen.getByLabelText("Code *")).toHaveValue("SH-1"));
    await pickGroup(page);
    await page.user.clear(screen.getByLabelText("Code *"));
    await page.user.type(screen.getByLabelText("Code *"), "SH-2");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Code already used/)).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it.each([
    ["Stock Item Deleted", { ok: true }, true],
    [/Item has movements/, respond(409, { message: "Item has movements" }), false],
  ])("deletes only after confirming: %s", async (shown, answer, closes) => {
    const { page, onOpenChange } = renderEdit({ api: (api) => api.delete(ITEM, answer) });
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(confirm.getByText("SH-1")).toBeInTheDocument();
    await page.user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    expect(page.sent("DELETE", ITEM)).toHaveLength(1);
    expect(onOpenChange.mock.calls).toEqual(closes ? [[false]] : []);
  });
});

const PRODUCTS = "/api/factory/bale-products";
function renderCreate(options: RenderPageOptions = {}, adminAuth?: { username: string; password: string }) {
  const onOpenChange = vi.fn();
  const page = renderPage(<CreateBaleProductDialog open onOpenChange={onOpenChange} adminAuth={adminAuth} />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get("/api/factory/categories", [
        { id: 4, name: "Shirts", nameAr: "قمصان", isActive: true },
        { id: 5, name: "Retired", nameAr: null, isActive: false },
      ]);
      api.get(PRODUCTS, []);
      options.api?.(api);
    },
  });
  return { page, onOpenChange };
}
async function fillRequired(page: ReturnType<typeof renderPage>) {
  await page.user.click(await screen.findByTestId("select-create-grade"));
  const [first] = await screen.findAllByRole("option");
  await page.user.click(first);
  await page.user.type(screen.getByTestId("input-name"), " Men Bag ");
}

describe("Create bale product", () => {
  it("requires a grade and name, and sends every field that was filled", async () => {
    const { page, onOpenChange } = renderCreate(
      { api: (api) => api.post(PRODUCTS, { id: 1, nameEn: "Men Bag", articleCode: "A-77" }) },
      { username: "boss", password: "pw" }
    );
    await page.user.click(await screen.findByTestId("button-submit"));
    expect(await screen.findByText("Grade is required")).toBeInTheDocument();
    expect(screen.getByText("English product name is required")).toBeInTheDocument();
    await fillRequired(page);
    await page.user.type(screen.getByTestId("input-name-ar"), "حقيبة");
    await page.user.click(screen.getByTestId("select-category"));
    expect(screen.queryByRole("option", { name: "Retired" })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: "Shirts / قمصان" }));
    await page.user.type(screen.getByTestId("input-weight"), "45");
    await page.user.type(screen.getByTestId("input-source"), "Italy");
    await page.user.type(screen.getByTestId("input-selling-price"), "80");
    await page.user.type(screen.getByTestId("input-description"), "Leather");
    await page.user.type(screen.getByTestId("input-description-ar"), "جلد");
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText('"Men Bag" created with article code A-77')).toBeInTheDocument();
    expect(page.sent("POST", PRODUCTS)).toEqual([
      {
        name: "Men Bag",
        nameEn: "Men Bag",
        nameAr: "حقيبة",
        descriptionEn: "Leather",
        descriptionAr: "جلد",
        grade: expect.any(String),
        categoryId: 4,
        source: "Italy",
        weightPerBaleKg: "45",
        description: "Leather",
        sellingPrice: "80",
        adminAuth: { username: "boss", password: "pw" },
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("leaves blank fields out and keeps the form when the server refuses", async () => {
    const { page, onOpenChange } = renderCreate({
      api: (api) => api.post(PRODUCTS, respond(409, { message: "Name already exists" })),
    });
    await fillRequired(page);
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText(/Name already exists/)).toBeInTheDocument();
    expect(page.sent("POST", PRODUCTS)).toEqual([
      {
        name: "Men Bag",
        nameEn: "Men Bag",
        nameAr: null,
        descriptionEn: null,
        descriptionAr: null,
        grade: expect.any(String),
      },
    ]);
    await page.user.click(screen.getByTestId("button-cancel"));
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });
});
