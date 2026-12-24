/**
 * Raw Production supplier categories: create, rename, delete with
 * confirmation and assigning suppliers — exact request bodies, blank names
 * that send nothing, server errors, and what Create Only users may do.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { openRawStock } from "./rawStockFixtures";

const CATEGORIES = [
  { id: 10, name: "Cyprus", displayOrder: 1 },
  { id: 11, name: "Australia", displayOrder: 2 },
];

async function openCategories(options: Parameters<typeof openRawStock>[0] = {}) {
  const page = openRawStock({
    ...options,
    api: (api) => {
      api.get("/api/factory/supplier-categories", CATEGORIES);
      api.post("/api/factory/supplier-categories", ({ body }) => ({ id: 12, ...(body as object) }));
      api.patch("/api/factory/supplier-categories/:id", ({ body }) => body as object);
      api.delete("/api/factory/supplier-categories/:id", { ok: true });
      api.patch("/api/factory/suppliers/:id", ({ body }) => body as object);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("button-manage-categories"));
  const dialog = await screen.findByRole("dialog", { name: "Manage Supplier Categories" });
  await within(dialog).findByText("Australia");
  return { page, dialog };
}

describe("Supplier categories", () => {
  it("counts the suppliers in each category", async () => {
    const { dialog } = await openCategories();
    expect(dialog).toHaveTextContent("Cyprus2 suppliers");
    expect(dialog).toHaveTextContent("Australia0 suppliers");
  });

  it("creates a category with a trimmed name, by button or Enter", async () => {
    const { dialog, page } = await openCategories();
    const name = within(dialog).getByTestId("input-new-category-name");
    const add = within(dialog).getByTestId("button-create-category");
    expect(add).toBeDisabled();
    await page.user.type(name, "   ");
    expect(add).toBeDisabled();
    await page.user.type(name, "{Enter}");
    expect(page.writes()).toEqual([]);
    await page.user.clear(name);
    await page.user.type(name, "  Kenya ");
    await page.user.click(add);
    await waitFor(() => expect(page.sent("POST", "/api/factory/supplier-categories")).toEqual([{ name: "Kenya" }]));
    await waitFor(() => expect(name).toHaveValue(""));
    await page.user.type(name, "Malta{Enter}");
    await waitFor(() => expect(page.sent("POST", "/api/factory/supplier-categories")).toHaveLength(2));
    expect(page.sent("POST", "/api/factory/supplier-categories")[1]).toEqual({ name: "Malta" });
  });

  it("shows why a category could not be created", async () => {
    const { dialog, page } = await openCategories({
      api: (api) => api.post("/api/factory/supplier-categories", respond(409, { message: "Category already exists" })),
    });
    await page.user.type(within(dialog).getByTestId("input-new-category-name"), "Cyprus{Enter}");
    expect(await screen.findByText("Category already exists")).toBeInTheDocument();
  });

  it("renames a category", async () => {
    const { dialog, page } = await openCategories();
    await page.user.click(within(dialog).getByTestId("button-rename-category-11"));
    expect(within(dialog).getByTestId("input-rename-category-11")).toHaveValue("Australia");
    const rename = within(dialog).getByTestId("input-rename-category-11");
    await page.user.clear(rename);
    await page.user.type(rename, " Oceania ");
    await page.user.click(within(dialog).getByTestId("button-save-rename-11"));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "PATCH", path: "/api/factory/supplier-categories/11", body: { name: "Oceania" } },
      ])
    );
    await waitFor(() => expect(within(dialog).queryByTestId("input-rename-category-11")).toBeNull());
  });

  it("renames with Enter and cancels with the close button", async () => {
    const { dialog, page } = await openCategories();
    await page.user.click(within(dialog).getByTestId("button-rename-category-10"));
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(within(dialog).queryByTestId("input-rename-category-10")).toBeNull();
    await page.user.click(within(dialog).getByTestId("button-rename-category-10"));
    await page.user.type(within(dialog).getByTestId("input-rename-category-10"), " East{Enter}");
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/supplier-categories/10")).toEqual([{ name: "Cyprus East" }])
    );
  });

  it("deletes a category only after confirmation", async () => {
    const { dialog, page } = await openCategories();
    await page.user.click(within(dialog).getByTestId("button-delete-category-11"));
    const confirm = await screen.findByRole("alertdialog", { name: 'Delete category "Australia"?' });
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(within(dialog).getByTestId("button-delete-category-11"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "DELETE", path: "/api/factory/supplier-categories/11", body: undefined },
      ])
    );
  });

  it("assigns a supplier to a category and back to uncategorized", async () => {
    const { dialog, page } = await openCategories();
    await page.user.click(within(dialog).getByTestId("select-supplier-category-3"));
    await page.user.click(await screen.findByRole("option", { name: "Australia" }));
    await page.user.click(within(dialog).getByTestId("select-supplier-category-1"));
    await page.user.click(await screen.findByRole("option", { name: "Uncategorized" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "PATCH", path: "/api/factory/suppliers/3", body: { supplierCategoryId: 11 } },
        { method: "PATCH", path: "/api/factory/suppliers/1", body: { supplierCategoryId: null } },
      ])
    );
  });

  it("reports a failed assignment", async () => {
    const { dialog, page } = await openCategories({
      api: (api) => api.patch("/api/factory/suppliers/:id", respond(403, { message: "Supplier is locked" })),
    });
    await page.user.click(within(dialog).getByTestId("select-supplier-category-3"));
    await page.user.click(await screen.findByRole("option", { name: "Cyprus" }));
    expect(await screen.findByText("Supplier is locked")).toBeInTheDocument();
  });

  it("keeps the name being typed, and the category, when a rename or delete is refused", async () => {
    const { dialog, page } = await openCategories({
      api: (api) => {
        api.patch("/api/factory/supplier-categories/:id", respond(409, { message: "Name already used" }));
        api.delete("/api/factory/supplier-categories/:id", respond(409, { message: "Category has suppliers" }));
      },
    });
    await page.user.click(within(dialog).getByTestId("button-rename-category-11"));
    await page.user.type(within(dialog).getByTestId("input-rename-category-11"), "n{Enter}");
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(within(dialog).getByTestId("input-rename-category-11")).toHaveValue("Australian");
    await page.user.click(within(dialog).getByTestId("button-delete-category-10"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Category has suppliers")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Cyprus2 suppliers");
  });
});
