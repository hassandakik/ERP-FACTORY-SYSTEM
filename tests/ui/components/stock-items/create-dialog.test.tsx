/** Creating a stock item from the items screen. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StockItemCreateDialog } from "@/components/StockItemCreateDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ITEMS = "/api/stock-items";
function renderCreate(options: RenderPageOptions = {}) {
  const onOpenChange = vi.fn();
  const page = renderPage(<StockItemCreateDialog open onOpenChange={onOpenChange} />, {
    ...options,
    api: (api) => {
      api.get("/api/stock-groups", [{ id: 3, code: "CL", name: "Clothing" }]);
      api.get("/api/stock-grades", [{ id: 6, name: "Grade A" }]);
      api.get("/api/stock-categories", [{ id: 8, name: "Summer" }]);
      options.api?.(api);
    },
  });
  return { page, onOpenChange };
}
async function pick(page: ReturnType<typeof renderPage>, testId: string, option: string) {
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
}
async function fill(page: ReturnType<typeof renderPage>) {
  await page.user.type(await screen.findByTestId("input-code"), "SH-9");
  await page.user.type(screen.getByTestId("input-name"), "Shirts");
  await page.user.type(screen.getByTestId("input-uom"), "Bale");
  await pick(page, "select-stock-group", "Clothing");
}

describe("Create stock item", () => {
  it("lists what is missing, then sends the item for the open company", async () => {
    const { page, onOpenChange } = renderCreate({ api: (api) => api.post(ITEMS, { id: 1 }) });
    await page.user.click(await screen.findByTestId("button-create"));
    expect(await screen.findByText("Validation Error")).toBeInTheDocument();
    expect(screen.getAllByText(/Stock Group is required/)).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);
    await fill(page);
    await pick(page, "select-grade", "Grade A");
    await pick(page, "select-category", "Summer");
    await page.user.click(screen.getByTestId("button-create"));
    expect(await screen.findByText("Stock Item Created")).toBeInTheDocument();
    expect(page.sent("POST", ITEMS)).toEqual([
      expect.objectContaining({
        code: "SH-9",
        name: "Shirts",
        uom: "Bale",
        stockGroupId: 3,
        gradeId: 6,
        categoryId: 8,
        companyId: 1,
        active: true,
      }),
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps what was typed when the server refuses, and Cancel closes without sending", async () => {
    const { page, onOpenChange } = renderCreate({
      api: (api) => api.post(ITEMS, respond(409, { message: "Code already used" })),
    });
    await fill(page);
    await page.user.click(screen.getByTestId("button-create"));
    expect(await screen.findByText(/Code already used/)).toBeInTheDocument();
    expect(screen.getByTestId("input-code")).toHaveValue("SH-9");
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(screen.getByTestId("button-cancel"));
    expect(onOpenChange.mock.calls).toEqual([[false]]);
    expect(page.sent("POST", ITEMS)).toHaveLength(1);
  });

  it("creates a missing stock group in place and selects it without submitting the item", async () => {
    let groups = [{ id: 3, code: "CL", name: "Clothing" }];
    const { page, onOpenChange } = renderCreate({
      api: (api) => {
        api.get("/api/stock-groups", () => groups);
        api.post("/api/stock-groups", () => {
          groups = [...groups, { id: 4, code: "Shoes", name: "Shoes" }];
          return { id: 4, companyId: 1, code: "Shoes", name: "Shoes" };
        });
      },
    });
    await page.user.type(await screen.findByTestId("input-code"), "SH-9");
    await page.user.click(screen.getByTestId("button-new-stock-group"));
    const dialog = within(await screen.findByTestId("dialog-create-stockGroup"));
    await page.user.type(dialog.getByTestId("input-name"), "Shoes");
    await page.user.click(dialog.getByTestId("button-save"));
    await waitFor(() => expect(screen.getByTestId("select-stock-group")).toHaveTextContent("Shoes"));
    expect(screen.queryByTestId("dialog-create-stockGroup")).toBeNull();
    expect(screen.getByTestId("input-code")).toHaveValue("SH-9");
    expect(page.sent("POST", "/api/stock-groups")).toEqual([
      expect.objectContaining({ name: "Shoes", code: "Shoes", companyId: 1 }),
    ]);
    expect(page.sent("POST", ITEMS)).toEqual([]);
    expect(screen.queryByText("Validation Error")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("does not offer a new stock group to Create Only, which the server refuses", async () => {
    renderCreate({ role: "Create Only" });
    await screen.findByTestId("input-code");
    expect(screen.queryByTestId("button-new-stock-group")).toBeNull();
  });
});
