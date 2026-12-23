/** Factory worker categories: groups of workers used as a filter. */
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { click, openRoster, worker, WORKERS } from "./rosterWorld";

const CATEGORIES = "/api/factory/worker-categories";
beforeEach(() => window.history.replaceState(null, "", "/?mode=categories"));
const openCategories = (options: RenderPageOptions = {}) =>
  openRoster({
    ...options,
    api: (api) => {
      api.get(CATEGORIES, [{ id: 5, name: "Pressing", workerIds: [2, 4] }]);
      options.api?.(api);
    },
  });
const name = (value: string) => fireEvent.change(screen.getByTestId("input-cat-name"), { target: { value } });

describe("worker categories", () => {
  it("lists each group with its active members, and returns to the roster", async () => {
    const crowd = Array.from({ length: 8 }, (_, index) => worker(index + 1, `Worker ${index + 1}`));
    const page = openCategories({
      api: (api) => {
        api.get(WORKERS, crowd);
        api.get(CATEGORIES, [
          { id: 5, name: "Pressing", workerIds: crowd.map(({ id }) => id) },
          { id: 6, name: "Empty", workerIds: null },
        ]);
      },
    });
    await waitFor(() => expect(screen.getByTestId("card-category-5")).toHaveTextContent("8 active workers"));
    expect(screen.getByTestId("card-category-5")).toHaveTextContent("Worker 6+2");
    expect(screen.getByTestId("card-category-6")).toHaveTextContent("0 active workers");
    await click(page, "button-back-to-workers");
    expect(await screen.findByTestId("workers-roster-page")).toBeVisible();
  });

  it("creates a group after asking for its name", async () => {
    const page = openCategories({
      api: (api) => {
        api.get(CATEGORIES, []);
        api.post(CATEGORIES, respond(400, { message: "Name already used" }));
      },
    });
    expect(await screen.findByText("No categories yet")).toBeVisible();
    await click(page, "button-add-category");
    await click(page, "button-save-cat");
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    name(" Loaders ");
    await click(page, "checkbox-cat-worker-10");
    await click(page, "checkbox-cat-worker-2");
    await click(page, "checkbox-cat-worker-2");
    await click(page, "button-save-cat");
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    page.api.post(CATEGORIES, { id: 6 });
    await click(page, "button-save-cat");
    expect(await screen.findByText("Category created")).toBeInTheDocument();
    expect(page.sent("POST", CATEGORIES).at(-1)).toEqual({ name: "Loaders", workerIds: [10] });
  });

  it("changes a group and drops members who left", async () => {
    const page = openCategories({ api: (api) => api.patch(`${CATEGORIES}/5`, respond(403, { message: "Locked" })) });
    await click(page, "button-edit-cat-5");
    expect(screen.getByTestId("label-cat-worker-4")).toHaveTextContent("Inactive");
    name("Press team");
    await click(page, "button-save-cat");
    expect(await screen.findByText("Locked")).toBeInTheDocument();
    page.api.patch(`${CATEGORIES}/5`, { id: 5 });
    await click(page, "button-save-cat");
    expect(await screen.findByText("Category updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${CATEGORIES}/5`).at(-1)).toEqual({ name: "Press team", workerIds: [2] });
    await click(page, "button-edit-cat-5");
    await click(page, "button-cancel-cat");
    await waitFor(() => expect(screen.queryByTestId("dialog-category-form")).not.toBeInTheDocument());
  });

  it("deletes a group only when confirmed", async () => {
    const page = openCategories({
      confirmHost: true,
      api: (api) => api.delete(`${CATEGORIES}/5`, respond(409, { message: "In use" })),
    });
    await click(page, "button-delete-cat-5");
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    for (const [answer, message] of [
      [respond(409, { message: "In use" }), "In use"],
      [{ success: true }, "Category deleted"],
    ] as const) {
      page.api.delete(`${CATEGORIES}/5`, answer);
      await click(page, "button-delete-cat-5");
      await page.user.click(await screen.findByRole("button", { name: "Delete" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
  });

  it("is the only page when the list is hidden, and is absent when switched off", async () => {
    const factoryAccess = {
      companyId: 1,
      hasFactoryAccess: true,
      fullAccess: false,
      pageKeys: [],
      hiddenCostFields: ["hide_tab_workers_list"],
    };
    const page = openCategories({ factoryAccess });
    await screen.findByTestId("card-category-5");
    expect(screen.queryByTestId("button-back-to-workers")).not.toBeInTheDocument();
    page.unmount();
    openCategories({ api: (api) => api.get("/api/factory/settings", { workersTabCategoriesEnabled: false }) });
    expect(await screen.findByTestId("workers-roster-page")).toBeVisible();
  });
});
