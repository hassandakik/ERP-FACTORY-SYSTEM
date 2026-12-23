/** The suppliers directory: finding, adding, editing, closing and removing suppliers. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { captureDownloads, sheetRows } from "../../settings/workbooks";
import { BALANCES, SUPPLIERS, choose, company, dialog, openSuppliers, pick, supplier, type } from "./suppliersPage";

const shown = () =>
  within(screen.getByLabelText("Supplier directory"))
    .queryAllByRole("button", { name: /^Open / })
    .map((button) => button.getAttribute("aria-label")?.slice(5));

afterEach(() => vi.restoreAllMocks());

describe("factory suppliers directory", () => {
  it("filters and searches, and hides closed suppliers until asked", async () => {
    const page = openSuppliers();
    await screen.findByTestId("btn-view-supplier-1");
    expect(shown()).toEqual(["Atlas Brokers", "Berlin Recycling", "Cairo Cotton"]);
    expect(screen.getByTestId("text-total-usd-owed")).toHaveTextContent("-$500.00");
    expect(screen.getByTestId("text-total-usd-overpaid")).toHaveTextContent("$120.50");
    expect(screen.getByText(/1 supplier\(s\) excluded/)).toBeInTheDocument();

    const expected: Record<string, string[]> = {
      Brokers: ["Atlas Brokers"],
      Standalone: ["Berlin Recycling", "Cairo Cotton"],
      "With Balance": ["Atlas Brokers", "Berlin Recycling", "Cairo Cotton"],
      "Zero Balance": [],
      "Has Foreign Currency": ["Atlas Brokers", "Berlin Recycling"],
      All: ["Atlas Brokers", "Berlin Recycling", "Cairo Cotton"],
    };
    for (const [option, names] of Object.entries(expected)) {
      await pick(page, screen.getByTestId("select-supplier-filter"), option);
      expect(shown(), option).toEqual(names);
    }
    await page.user.click(screen.getByRole("switch", { name: "Show inactive" }));
    expect(shown()).toContain("Dormant Mills");
    await page.user.type(screen.getByRole("textbox", { name: "Search suppliers" }), "nobody");
    expect(screen.getByText("No suppliers found")).toBeInTheDocument();
    await page.user.click(screen.getByRole("switch", { name: "Include OTW" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", BALANCES).some((call) => call.url.endsWith("includeOtw=true"))).toBe(true)
    );
  });

  it("adds a linked supplier and shows it without reloading the page", async () => {
    let rows: object[] = company();
    let answer: object = respond(409, { message: "Name already used" });
    const page = openSuppliers({
      api: (api) => {
        api.get(BALANCES, () => rows);
        api.post(SUPPLIERS, () => answer);
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Add Supplier" }));
    const form = await dialog("Add New Supplier");
    expect(form.getByTestId("button-save-supplier")).toBeDisabled();
    await pick(page, form.getByRole("combobox", { name: "Account Type" }), "Linked Supplier (Sub-Account)");
    await pick(page, form.getByRole("combobox", { name: "Parent Broker" }), "Atlas Brokers");
    type(form.getByRole("textbox", { name: "Name" }), "Nice Wool");
    for (const field of ["Contact Person", "Phone", "Email", "Address", "Notes"])
      type(form.getByLabelText(field), field === "Email" ? "n@w.fr" : `${field}!`);
    await page.user.click(form.getByRole("button", { name: "Create" }));
    expect(await screen.findByText(/Name already used/)).toBeInTheDocument();
    answer = {};
    rows = [...rows, supplier(9, "New On List")];
    await page.user.click(form.getByRole("button", { name: "Create" }));
    expect(await screen.findByTestId("btn-view-supplier-9")).toBeInTheDocument();
    expect(page.sent("POST", SUPPLIERS)[1]).toEqual({
      name: "Nice Wool",
      contactPerson: "Contact Person!",
      phone: "Phone!",
      email: "n@w.fr",
      address: "Address!",
      notes: "Notes!",
      isBroker: false,
      parentId: 1,
    });
  });

  it("settles a supplier's own balance and exports what is on screen", async () => {
    const page = openSuppliers();
    await choose(page, 4, "FX Settlement (GBP)");
    const settle = await dialog("Settle GBP → USD");
    expect(settle.getByRole("textbox", { name: "Amount (GBP)" })).toHaveValue("80.00");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.type(screen.getByRole("textbox", { name: "Search suppliers" }), "a");
    const saved = captureDownloads();
    await page.user.click(screen.getByTestId("button-export-suppliers-directory"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });

    const cells = JSON.stringify(await sheetRows(saved[0].blob));
    for (const text of ["Atlas Brokers", "Broker", "Cairo Cotton", "120.5", "-500"]) expect(cells).toContain(text);
    expect(cells).not.toContain("Berlin Recycling");
  });

  it("edits a supplier into a broker and reports a refused change", async () => {
    let answer: object = respond(400, { message: "Supplier has history" });
    const page = openSuppliers({ api: (api) => api.patch(`${SUPPLIERS}/4`, () => answer) });
    await choose(page, 4, "Edit");
    const form = await dialog("Edit Supplier");
    expect(form.getByRole("textbox", { name: "Contact Person" })).toHaveValue("Uma");
    await pick(page, form.getByRole("combobox", { name: "Account Type" }), "Broker (Parent Account)");
    await page.user.click(form.getByRole("button", { name: "Update" }));
    expect(await screen.findByText(/Supplier has history/)).toBeInTheDocument();
    answer = {};
    await page.user.click(form.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("PATCH", `${SUPPLIERS}/4`)[1]).toMatchObject({
      id: 4,
      isBroker: true,
      parentId: null,
      phone: "555",
    });
  });

  it("adds under a broker with the broker fixed, and forgets it on cancel", async () => {
    const page = openSuppliers();
    await choose(page, 1, "Add Linked Supplier");
    let form = await dialog("Add New Supplier");
    expect(form.getByRole("combobox", { name: "Parent Broker" })).toBeDisabled();
    await page.user.click(form.getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByRole("button", { name: "Add Supplier" }));
    form = await dialog("Add New Supplier");
    expect(form.queryByRole("combobox", { name: "Parent Broker" })).toBeNull();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("makes a broker, closes and reopens suppliers, refreshing the list each time", async () => {
    let rows: object[] = company();
    const page = openSuppliers({
      api: (api) => {
        api.get(BALANCES, () => rows);
        api.patch(`${SUPPLIERS}/5/set-broker`, {});
        api.delete(`${SUPPLIERS}/5`, () => {
          rows = company().filter((row) => row.id !== 5);
          return {};
        });
        api.patch(`${SUPPLIERS}/6/reactivate`, respond(500, { message: "Try later" }));
      },
    });
    await choose(page, 5, "Make Broker");
    expect(await screen.findByText("Supplier marked as Broker")).toBeInTheDocument();
    expect(page.sent("PATCH", `${SUPPLIERS}/5/set-broker`)).toEqual([{ isBroker: true }]);
    await choose(page, 5, "Deactivate");
    await waitFor(() => expect(shown()).not.toContain("Cairo Cotton"));
    await page.user.click(screen.getByRole("switch", { name: "Show inactive" }));
    await choose(page, 6, "Reactivate");
    expect(await screen.findByText(/Try later/)).toBeInTheDocument();
  });

  it("deletes permanently after a confirmation, and says why when a supplier has history", async () => {
    const page = openSuppliers({
      api: (api) => api.delete(`${SUPPLIERS}/4/permanent`, respond(409, { message: "It has containers" })),
    });
    await choose(page, 4, "Delete Permanently");
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await choose(page, 4, "Delete Permanently");
    await page.user.click(await screen.findByRole("button", { name: /^(Yes, )?Delete/ }));
    expect(await screen.findByText(/It has containers/)).toBeInTheDocument();
    expect(page.writes().map((write) => write.path)).toEqual([`${SUPPLIERS}/4/permanent`]);
  });

  it("offers a view-only user no changes", async () => {
    openSuppliers({ role: "View Only" });
    await screen.findByTestId("btn-view-supplier-1");
    expect(screen.queryByRole("button", { name: "Add Supplier" })).toBeNull();
    expect(screen.queryByTestId("btn-menu-supplier-1")).toBeNull();
  });
});
