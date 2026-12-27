/**
 * Factory Containers — the on-the-way summary (default view): supplier groups,
 * per-container values by currency, the grand totals, and the load states.
 */
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import FactoryContainersHub from "@/pages/factory/FactoryContainersHub";
import { renderPage, respond } from "../../pageHarness";
import { ALL_CONTAINERS, ATLAS, OFFLOADED, openContainers } from "./containerFixtures";

describe("Factory containers on-the-way summary", () => {
  it("groups active containers by supplier with kg and value totals per currency", async () => {
    const page = openContainers();

    const atlas = await screen.findByRole("button", { name: "Atlas Textiles, 2 containers" });
    const none = screen.getByRole("button", { name: "No Supplier, 1 containers" });
    expect(within(atlas).getByText("30,000 kg")).toBeInTheDocument();
    expect(within(atlas).getByText("$ 11,500.00")).toBeInTheDocument();
    expect(within(atlas).getByText("€ 4,050.00")).toBeInTheDocument();
    expect(within(none).getByText("$ 5,025.00")).toBeInTheDocument();
    // The offloaded container is not on the way.
    expect(screen.queryByText("OOLU-004")).not.toBeInTheDocument();

    expect(screen.getByTestId("text-otw-grand-containers")).toHaveTextContent("3");
    expect(screen.getByTestId("text-otw-grand-kg")).toHaveTextContent("35,000");
    const grand = screen.getByTestId("text-otw-grand-totals");
    expect(grand).toHaveTextContent("EUR€ 4,050.00USD$ 16,525.00");

    await page.user.click(atlas);
    const row = await screen.findByTestId("row-otw-container-2");
    expect(within(row).getByText("MSKU-002")).toBeInTheDocument();
    expect(within(row).getByText("10,000")).toBeInTheDocument();
    expect(within(row).getByText("€ 4,050.00")).toBeInTheDocument();
    expect(within(row).getByText("In Transit")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-otw-container-1")).getByText("Italy")).toBeInTheDocument();
    expect(screen.getByText("Supplier total")).toBeInTheDocument();

    // Clicking a container opens its detail dialog.
    await page.user.click(row);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("EUR 4,000")).toBeInTheDocument();
    expect(within(dialog).getByText("1 EUR = 1.1 USD")).toBeInTheDocument();

    // Collapsing the group hides its rows again.
    await page.user.keyboard("{Escape}");
    await page.user.click(atlas);
    expect(screen.queryByTestId("row-otw-container-2")).not.toBeInTheDocument();
  });

  it("shows the empty state when nothing is on the way", async () => {
    openContainers({ containers: [OFFLOADED] });
    expect(await screen.findByText("No containers currently on the way.")).toBeInTheDocument();
    expect(screen.queryByTestId("div-otw-grand-total")).not.toBeInTheDocument();
  });

  it("keeps the notes typed into the notes box", async () => {
    const page = openContainers({ containers: [] });
    const notes = await screen.findByRole("textbox", { name: "Container notes" });
    await page.user.type(notes, "Call the port on Monday");
    expect(notes).toHaveValue("Call the port on Monday");
  });

  it("shows a load error and retries", async () => {
    let attempts = 0;
    const page = openContainers({
      api: (api) =>
        api.get("/api/factory/containers", () => {
          attempts += 1;
          return attempts === 1 ? respond(500, { message: "database offline" }) : ALL_CONTAINERS;
        }),
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load factory containers");
    expect(alert).toHaveTextContent("database offline");
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Atlas Textiles, 2 containers" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the loading state until containers arrive", async () => {
    openContainers({ api: (api) => api.get("/api/factory/containers", () => new Promise(() => undefined)) });
    expect(await screen.findByText("Loading factory containers…")).toBeInTheDocument();
  });

  it("is mounted by the containers hub with its stock allocation link", async () => {
    renderPage(<FactoryContainersHub />, {
      appMode: "factory",
      api: (api) => {
        api.get("/api/factory/containers", [ALL_CONTAINERS[0]]);
        api.get("/api/factory/suppliers", [ATLAS]);
      },
    });
    expect(await screen.findByRole("link", { name: /Stock Allocation/ })).toHaveAttribute(
      "href",
      "/factory/stock-allocation-v5"
    );
    expect(await screen.findByRole("button", { name: "Atlas Textiles, 1 containers" })).toBeInTheDocument();
  });

  it("navigates to the create page from Add Container", async () => {
    const page = openContainers();
    await page.user.click(await screen.findByRole("button", { name: /Add Container/ }));
    expect(page.path()).toBe("/factory/containers/new");
  });

  it("hides Add Container from Create Only users", async () => {
    openContainers({ role: "Create Only" });
    await screen.findByRole("button", { name: "Atlas Textiles, 2 containers" });
    expect(screen.queryByRole("button", { name: /Add Container/ })).not.toBeInTheDocument();
  });
});
