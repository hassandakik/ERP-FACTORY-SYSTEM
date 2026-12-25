/**
 * Factory Containers — column rules on the on-the-way summary and the All
 * Containers list. Both read the complete company list; amounts are never
 * filter options, and a rule never leaves a hidden container selected.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { RenderedPage } from "../../pageHarness";
import { openContainers } from "./containerFixtures";

async function keepOnly(page: RenderedPage, testId: string, dialogName: string, option: string) {
  await page.user.click(await screen.findByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialogName });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(picker).findByRole("checkbox", { name: option }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("Factory containers column filters", () => {
  it("filters the on-the-way summary and its totals, without offering amounts", async () => {
    const page = openContainers();
    await screen.findByRole("button", { name: "Atlas Textiles, 2 containers" });
    expect(screen.queryByTestId("factory-otw-containers-desktop-value")).toBeNull();

    await keepOnly(page, "factory-otw-containers-desktop-status", "Status column filter", "In Transit");

    expect(await screen.findByRole("button", { name: "Atlas Textiles, 1 containers" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^No Supplier/ })).toBeNull();
    expect(screen.getByTestId("text-otw-grand-containers")).toHaveTextContent("1");
    expect(screen.getByTestId("text-otw-grand-kg")).toHaveTextContent("10,000");
    expect(screen.getByTestId("text-otw-grand-totals")).toHaveTextContent("EUR€ 4,050.00");
    expect(page.writes()).toEqual([]);
  });

  it("filters the list on top of the toolbar and drops the selection it would hide", async () => {
    const page = openContainers();
    await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
    const list = await screen.findByRole("region", { name: "All factory containers" });
    await page.user.click(within(list).getByTestId("checkbox-select-all"));
    expect(screen.getByTestId("button-delete-selected")).toHaveTextContent("Delete Selected (4)");

    await keepOnly(page, "factory-containers-desktop-supplier", "Supplier column filter", "No Supplier");

    await waitFor(() => expect(within(list).getByText("Containers (1 of 4)")).toBeInTheDocument());
    expect(within(list).queryByTestId("row-supplier-group-Atlas Textiles")).toBeNull();
    expect(within(list).getByTestId("row-supplier-group-__none__")).toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-selected")).toBeNull();
    expect(screen.queryByTestId("factory-containers-desktop-commission")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
