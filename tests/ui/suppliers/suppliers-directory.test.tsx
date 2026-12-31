/** Suppliers page: the list, its totals, search and filters, and where each action goes. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../pageHarness";
import { fill } from "../pageControls";
import { openSuppliers, supplier } from "./suppliersPage";

const rows = () => screen.getAllByTestId(/^row-supplier-/).map((row) => row.getAttribute("data-testid"));

describe("the supplier list", () => {
  it("shows who is owed what, hiding settled suppliers until asked", async () => {
    const page = openSuppliers();
    expect(await screen.findByTestId("row-supplier-1")).toHaveTextContent(
      /Zed Traders.*1 container.*Active.*100%.*375Cr.*We Owe/
    );
    expect(screen.getByTestId("row-supplier-2")).toHaveTextContent(/Acme Mills.*3 containers.*Inactive.*20Dr/);
    expect(rows()).toEqual(["row-supplier-2", "row-supplier-1"]);
    expect(screen.getByTestId("text-active-suppliers")).toHaveTextContent("2");
    expect(screen.getByTestId("text-total-containers")).toHaveTextContent("4");
    expect(screen.getByTestId("text-we-owe")).toHaveTextContent("375");
    expect(screen.getByTestId("text-owed-to-us")).toHaveTextContent("20");
    expect(screen.getByTestId("text-total-balance")).toHaveTextContent("355");
    expect(screen.getByTestId("notice-hidden-zero-balances")).toHaveTextContent(
      "1 supplier with a zero balance is hidden"
    );

    // The button names what a click does, as on Customers.
    expect(screen.getByTestId("button-toggle-zero-balance")).toHaveTextContent("Show Zero");
    await page.user.click(screen.getByTestId("button-toggle-zero-balance"));
    expect(screen.getByTestId("button-toggle-zero-balance")).toHaveTextContent("Hide Zero");
    expect(screen.queryByTestId("notice-hidden-zero-balances")).toBeNull();
    expect(rows()).toEqual(["row-supplier-2", "row-supplier-3", "row-supplier-1"]);
    expect(screen.getByTestId("row-supplier-3")).toHaveTextContent("No containers");
    expect(screen.getByTestId("text-balance-3")).toHaveTextContent("—");
  });

  it("searches by name and puts everything back with Reset", async () => {
    const page = openSuppliers();
    await screen.findByTestId("row-supplier-1");
    fill("input-supplier-search", "acme");
    await waitFor(() => expect(rows()).toEqual(["row-supplier-2"]));
    fill("input-supplier-search", "nobody");
    expect(await screen.findByText("No results")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it("lists only the suppliers behind the We Owe or Owed to Us card", async () => {
    const page = openSuppliers();
    await screen.findByTestId("row-supplier-1");
    const weOwe = screen.getByRole("button", { name: /^We Owe/i });
    const owedToUs = screen.getByRole("button", { name: /^Owed to Us/i });
    await page.user.click(weOwe);
    expect(rows()).toEqual(["row-supplier-1"]);
    expect(weOwe).toHaveAttribute("aria-pressed", "true");
    await page.user.click(owedToUs);
    expect(rows()).toEqual(["row-supplier-2"]);
    expect(weOwe).toHaveAttribute("aria-pressed", "false");
    // The totals stay whole while the list is narrowed.
    expect(screen.getByTestId("text-we-owe")).toHaveTextContent("375");
    await page.user.click(owedToUs);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Net Outstanding/i })).toBeNull();
    await page.user.click(weOwe);
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it("finds a zero-balance supplier by name, and shows them all from the notice", async () => {
    const page = openSuppliers();
    await screen.findByTestId("row-supplier-1");
    fill("input-supplier-search", "quiet");
    await waitFor(() => expect(rows()).toEqual(["row-supplier-3"]));
    expect(screen.queryByTestId("notice-hidden-zero-balances")).toBeNull();
    fill("input-supplier-search", "");
    await page.user.click(await screen.findByTestId("button-show-zero-balances"));
    expect(rows()).toHaveLength(3);
  });

  it("says every supplier has a zero balance instead of no results", async () => {
    const page = openSuppliers({ api: (api) => api.get("/api/suppliers/stats", [supplier(7, "New Mill")]) });
    expect(await screen.findByText("All suppliers have a zero balance")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-zero-balances"));
    expect(screen.getByTestId("row-supplier-7")).toBeInTheDocument();
  });

  it("says the list could not load and loads it on retry", async () => {
    let up = false;
    const page = openSuppliers({
      api: (api) =>
        api.get("/api/suppliers/stats", () =>
          up ? [supplier(5, "Back", { balance: 1 })] : respond(400, { message: "no" })
        ),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-supplier-5")).toBeInTheDocument();
  });

  it("says where to create the first supplier", async () => {
    openSuppliers({ api: (api) => api.get("/api/suppliers/stats", []) });
    expect(await screen.findByText("Use Add Supplier above to create your first supplier")).toBeInTheDocument();
    expect(screen.getByTestId("button-add-supplier")).toBeInTheDocument();
  });

  it("creates a supplier from the list and shows it", async () => {
    let suppliers = [supplier(1, "Zed Traders", { balance: 375 })];
    const page = openSuppliers({
      api: (api) => {
        api.get("/api/suppliers/stats", () => suppliers);
        api.post("/api/suppliers", () => {
          suppliers = [...suppliers, supplier(9, "New Mill", { balance: 5 })];
          return { id: 9, companyId: 1, legalName: "New Mill" };
        });
      },
    });
    await screen.findByTestId("row-supplier-1");
    await page.user.click(screen.getByTestId("button-add-supplier"));
    await page.user.type(await screen.findByTestId("input-legal-name"), "New Mill");
    await page.user.click(screen.getByTestId("button-save"));
    expect(await screen.findByTestId("row-supplier-9")).toBeInTheDocument();
    expect(screen.queryByTestId("dialog-create-supplier")).toBeNull();
    expect(page.sent("POST", "/api/suppliers")).toEqual([expect.objectContaining({ legalName: "New Mill" })]);
  });

  it.each([
    ["Create Only", true],
    ["View Only", false],
  ])("offers Add Supplier to %s only when the server accepts it", async (role, offered) => {
    openSuppliers({ role });
    await screen.findByTestId("row-supplier-1");
    expect(Boolean(screen.queryByTestId("button-add-supplier"))).toBe(offered);
  });
});

describe("list actions", () => {
  it("opens the proformas and the edit form without opening the statement", async () => {
    const page = openSuppliers({}, true);
    await page.user.click(await screen.findByTestId("button-proformas-supplier-1"));
    expect(page.path()).toBe("/suppliers/1/proformas");
    await page.user.click(screen.getByTestId("button-edit-supplier-1"));
    expect(page.path()).toBe("/suppliers/1/edit");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Suppliers" })).toBeNull();
  });

  it("does not let a view-only user edit a supplier", async () => {
    const page = openSuppliers({ role: "View Only" });
    const row = await screen.findByTestId("row-supplier-1");
    const edit = within(row).queryByTestId("button-edit-supplier-1");
    if (edit) await page.user.click(edit);
    expect(page.path()).toBe("/suppliers");
  });

  it("keeps a properties company in its own workspace", async () => {
    const page = openSuppliers({ company: { companyType: "properties" } });
    // Settled suppliers stay hidden here too, until asked for.
    expect(await screen.findByTestId("row-supplier-1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-supplier-3")).toBeNull();
    await page.user.click(screen.getByTestId("button-toggle-zero-balance"));
    expect(screen.getByTestId("row-supplier-3")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-edit-supplier-1"));
    expect(page.path()).toBe("/properties/suppliers/1/edit");
    await page.user.click(screen.getByTestId("button-proformas-supplier-1"));
    expect(page.path()).toBe("/properties/suppliers/1/proformas");
    await page.user.click(screen.getByTestId("button-properties-add-supplier"));
    expect(page.path()).toBe("/properties/master-data?entity=supplier");
  });

  it("points an empty properties company at its own add button", async () => {
    openSuppliers({
      company: { companyType: "properties" },
      api: (api) => api.get("/api/suppliers/stats", []),
    });
    expect(await screen.findByText("Use Add Supplier above to create your first supplier")).toBeInTheDocument();
  });
});
