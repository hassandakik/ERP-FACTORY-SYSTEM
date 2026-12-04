/**
 * Factory Containers — the "All Containers" list: supplier groups with weight
 * and value totals, per-row values, filters, selection and read-only roles.
 */
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import type { RenderedPage } from "../../pageHarness";
import { OFFLOADED, openContainers } from "./containerFixtures";

async function showList(page: RenderedPage) {
  await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
  return screen.findByRole("region", { name: "All factory containers" });
}

describe("Factory containers list", () => {
  it("shows supplier group totals and each container's weight and value", async () => {
    const page = openContainers();
    const list = await showList(page);
    expect(within(list).getByText("Containers (4)")).toBeInTheDocument();

    const atlas = within(list).getByTestId("row-supplier-group-Atlas Textiles");
    expect(within(atlas).getByText("3 containers")).toBeInTheDocument();
    expect(within(atlas).getByText("38,000")).toBeInTheDocument();
    expect(within(atlas).getByText("USD 13,200")).toBeInTheDocument();
    expect(within(atlas).getByText("EUR 4,050")).toBeInTheDocument();
    const none = within(list).getByTestId("row-supplier-group-__none__");
    expect(within(none).getByText("1 container")).toBeInTheDocument();
    expect(within(none).getByText("USD 5,025")).toBeInTheDocument();

    // Groups start collapsed; expand Atlas to see its rows.
    expect(screen.queryByTestId("row-factory-container-1")).not.toBeInTheDocument();
    await page.user.click(atlas);
    const first = screen.getByTestId("row-factory-container-1");
    expect(within(first).getByText("USD 300")).toBeInTheDocument();
    expect(within(first).getByTestId("text-weight-1")).toHaveTextContent("20,000");
    expect(within(first).getByText("USD 11,200")).toBeInTheDocument();
    expect(within(first).getByText("Pending")).toBeInTheDocument();
    const eur = screen.getByTestId("row-factory-container-2");
    expect(within(eur).getByText("EUR 4,050")).toBeInTheDocument();
    expect(within(eur).getByText("—")).toBeInTheDocument();

    // Offloaded rows offer post-offload charges and reversal instead of offload.
    const offloaded = screen.getByTestId("row-factory-container-4");
    expect(within(offloaded).getByRole("button", { name: "Add Post-Offload Charges" })).toBeEnabled();
    expect(within(offloaded).getByRole("button", { name: "Reverse Offload" })).toBeEnabled();
    expect(within(offloaded).queryByRole("button", { name: "Offload to Production" })).not.toBeInTheDocument();

    // Offload sends the user to raw stock.
    await page.user.click(within(first).getByRole("button", { name: "Offload to Production" }));
    expect(page.path()).toBe("/factory/raw-stock");
  });

  it("filters by search text and by status, and resets", async () => {
    const page = openContainers();
    const list = await showList(page);

    await page.user.type(within(list).getByTestId("input-search-containers"), "TGHU");
    expect(await within(list).findByText("Containers (1 of 4)")).toBeInTheDocument();
    expect(within(list).queryByTestId("row-supplier-group-Atlas Textiles")).not.toBeInTheDocument();

    await page.user.click(within(list).getByTestId("button-reset-filters"));
    expect(await within(list).findByText("Containers (4)")).toBeInTheDocument();

    await page.user.type(within(list).getByTestId("input-search-containers"), "nothing-like-this");
    expect(await within(list).findByText("No matching containers")).toBeInTheDocument();
    expect(within(list).getByText("Try adjusting your search or filter")).toBeInTheDocument();
  });

  it.each([
    ["Offloaded", "Containers (1 of 4)"],
    ["In Transit", "Containers (1 of 4)"],
    ["Has Weight", "Containers (4)"],
    ["No Weight", "Containers (0 of 4)"],
  ])("narrows the list with the %s status filter", async (label, heading) => {
    const page = openContainers();
    const list = await showList(page);
    await page.user.click(within(list).getByTestId("select-filter-status"));
    await page.user.click(await screen.findByRole("option", { name: label }));
    expect(await within(list).findByText(heading)).toBeInTheDocument();
  });

  it("shows the empty state when the company has no containers", async () => {
    const page = openContainers({ containers: [] });
    const list = await showList(page);
    expect(within(list).getByText("No factory containers yet")).toBeInTheDocument();
    expect(within(list).getByText("Add your first container to start tracking arrivals")).toBeInTheDocument();
  });

  it("selects containers and offers a bulk delete; back to summary clears it", async () => {
    const page = openContainers();
    const list = await showList(page);
    await page.user.click(within(list).getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete Selected (4)");

    await page.user.click(within(list).getByRole("checkbox", { name: "Select all" }));
    expect(screen.queryByTestId("button-delete-selected")).not.toBeInTheDocument();

    await page.user.click(within(list).getByTestId("row-supplier-group-__none__"));
    await page.user.click(screen.getByRole("checkbox", { name: "TGHU-003" }));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete Selected (1)");
    await page.user.click(screen.getByRole("checkbox", { name: "TGHU-003" }));
    expect(screen.queryByTestId("button-delete-selected")).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "TGHU-003" }));

    await page.user.click(screen.getByRole("button", { name: /Factory Containers/ }));
    expect(await screen.findByTestId("factory-containers-summary")).toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-selected")).not.toBeInTheDocument();
  });

  it("disables every change control for View Only users and sends nothing", async () => {
    const page = openContainers({ role: "View Only", containers: [OFFLOADED] });
    const list = await showList(page);
    await page.user.click(within(list).getByTestId("row-supplier-group-Atlas Textiles"));
    const row = screen.getByTestId("row-factory-container-4");
    const denied = "Your role can view existing records but cannot change, delete, approve or reverse them.";
    const buttons = within(row).getAllByRole("button", { name: denied });
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(button).toBeDisabled();

    await page.user.click(within(list).getByRole("checkbox", { name: "Select all" }));
    expect(screen.queryByTestId("button-delete-selected")).not.toBeInTheDocument();

    await page.user.click(within(row).getByRole("button", { name: "OOLU-004" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Edit" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});
