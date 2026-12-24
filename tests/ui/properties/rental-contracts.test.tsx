/** Units and leases: adding, renaming and deleting units; starting, editing, re-pricing and ending contracts. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { answer, choose, fill, optionsOf } from "../pageControls";
import { respond, type RenderedPage } from "../pageHarness";
import { ERP, FACTORY, PROPERTIES, contract, openRentals, openUnit, today, unit } from "./rentalPage";

const press = (page: RenderedPage, name: string | RegExp) => page.user.click(screen.getByRole("button", { name }));

describe("units", () => {
  it("adds a warehouse with an upper-case location", async () => {
    const { page } = openRentals({ api: (api) => api.post(`${PROPERTIES}/units`, respond(201, { id: 9 })) });
    await press(page, "Add Warehouse");
    const dialog = within(await screen.findByRole("dialog", { name: "Add New Warehouse" }));
    expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
    fill(dialog.getByLabelText(/^Unit #/), "B7");
    fill(dialog.getByLabelText(/^Location Group/), "lshi");
    fill(dialog.getByLabelText("Size"), "420 m²");
    await waitFor(() => expect(dialog.getByRole("button", { name: "Create" })).toBeEnabled());
    await page.user.click(dialog.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Unit created")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/units`)).toEqual([
      expect.objectContaining({ unitNumber: "B7", locationGroup: "LSHI", size: "420 m²", unitType: "WAREHOUSE" }),
    ]);
  });

  it("keeps the shop form open when the server refuses it", async () => {
    const { page } = openRentals({
      module: "ERP",
      api: (api) => api.post(`${ERP}/units`, respond(409, { message: "Unit number exists" })),
    });
    await press(page, "Add Shop");
    const dialog = within(await screen.findByRole("dialog", { name: "Add New Shop" }));
    fill(dialog.getByLabelText(/^Unit #/), "S1");
    fill(dialog.getByLabelText(/^Location Group/), "Market");
    await waitFor(() => expect(dialog.getByRole("button", { name: "Create" })).toBeEnabled());
    await page.user.click(dialog.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("Unit number exists")).toBeInTheDocument();
    expect(dialog.getByLabelText(/^Unit #/)).toHaveValue("S1");
  });

  it("deletes a vacant unit after confirmation and never a leased one", async () => {
    const replies = [respond(409, { message: "Unit has history" }), respond(204)];
    const { page } = openRentals({ api: (api) => api.delete(`${PROPERTIES}/units/2`, () => replies.shift()) });
    await page.user.click(await screen.findByRole("button", { name: "Delete A2" }));
    await answer(page, "Delete Unit");
    expect(await screen.findByText("Unit has history")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await page.user.click(screen.getByRole("button", { name: "Delete A2" }));
    await answer(page, "Delete Unit");
    expect(await screen.findByText("Unit deleted")).toBeInTheDocument();
    expect(page.sent("DELETE", `${PROPERTIES}/units/2`)).toHaveLength(2);
  });

  it("renames a whole location group", async () => {
    const { page } = openRentals();
    await page.user.click(await screen.findByRole("button", { name: "Rename location group KOLWEZI" }));
    const dialog = within(await screen.findByRole("dialog"));
    fill(dialog.getByRole("textbox"), "kolwezi north");
    await waitFor(() => expect(dialog.getByTestId("button-properties-rental-warehouses-save-group")).toBeEnabled());
    await page.user.click(dialog.getByTestId("button-properties-rental-warehouses-save-group"));
    expect(await screen.findByText("Location group renamed")).toBeInTheDocument();
    const [body] = page.sent("PATCH", `${PROPERTIES}/units/1`) as Array<{ locationGroup: string }>;
    expect(body).toMatchObject({ renameGroup: true });
    expect(body.locationGroup.toLowerCase()).toBe("kolwezi north");
  });

  it("edits a vacant unit's name and dimensions", async () => {
    const { page } = openRentals();
    const dialog = await openUnit(page, "A2", "Edit Info");
    const save = dialog.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fill(dialog.getByLabelText("Unit Name"), "a2b");
    fill(dialog.getByLabelText("Dimensions"), "");
    await page.user.click(save);
    expect(await screen.findByText("Unit info updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROPERTIES}/units/2`)).toEqual([
      expect.objectContaining({ unitNumber: "A2B", dimensions: null }),
    ]);
  });
});

describe("starting a contract", () => {
  it("sends the agreed terms once and closes", async () => {
    const { page } = openRentals({ currency: { base: "USD", display: "ZMW", rate: 26, selected: "ZMW" } });
    const dialog = await openUnit(page, "A2", "New Contract");
    const start = dialog.getByRole("button", { name: "Start Contract" });
    expect(start).toBeDisabled();
    expect(dialog.getByRole("combobox", { name: "Currency" })).toHaveTextContent("ZMW");
    await choose(page, dialog.getByRole("combobox", { name: "Currency" }), "USD");
    fill(dialog.getByLabelText("Tenant Name *"), "Acme Traders");
    fill(dialog.getByLabelText("Start Date *"), "2026-04-22");
    expect(dialog.getByText("Charges on the 22nd of each month")).toBeInTheDocument();
    fill(dialog.getByLabelText("Monthly Rental Amount *"), "450");
    fill(dialog.getByLabelText("Agreed Opening Amount"), "120.50");
    fill(dialog.getByLabelText("Guarantee Amount"), "900");
    fill(dialog.getByLabelText("Guarantee Period"), "2 MONTHS");
    fill(dialog.getByLabelText("Notes"), "Corner unit");
    await page.user.click(start);
    expect(await screen.findByText("Contract started")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts`)).toEqual([
      {
        tenantName: "Acme Traders",
        rentalAmount: "450",
        openingAmount: "120.50",
        guaranteeAmount: "900",
        guaranteePeriod: "2 MONTHS",
        startDate: "2026-04-22",
        notes: "Corner unit",
        currency: "USD",
        unitId: 2,
        isInternal: false,
        clientRequestId: expect.any(String),
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("links a Factory shop to the chosen Properties company and keeps the request on retry", async () => {
    const { page } = openRentals({
      module: "FACTORY",
      api: (api) => api.post(`${FACTORY}/contracts`, respond(500, { message: "Ledger row failed" })),
    });
    const dialog = await openUnit(page, "A2");
    fill(dialog.getByLabelText("Tenant Name *"), "Own shop");
    fill(dialog.getByLabelText("Monthly Rental Amount *"), "100");
    await page.user.click(dialog.getByRole("switch", { name: "Internal Lease" }));
    await choose(page, dialog.getByRole("combobox", { name: "Properties company (optional)" }), "Sister Co");
    await page.user.click(dialog.getByRole("button", { name: "Start Contract" }));
    expect(await screen.findByText("Ledger row failed")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Start Contract" }));
    await waitFor(() => expect(page.sent("POST", `${FACTORY}/contracts`)).toHaveLength(2));
    const [first, second] = page.sent("POST", `${FACTORY}/contracts`);
    expect(first).toMatchObject({
      isInternal: true,
      linkedCompanyId: 8,
      openingAmount: null,
      guaranteeAmount: "0",
      startDate: today(),
    });
    expect(second).toEqual(first);
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("changing a contract", () => {
  it("saves the unit and the contract separately", async () => {
    const { page } = openRentals({
      api: (api) => api.patch(`${PROPERTIES}/contracts/1/info`, respond(409, { message: "Rent already posted" })),
    });
    const dialog = await openUnit(page, "A1", "Edit Info");
    const [saveUnit, saveContract] = [/Save Unit Info/, /Save Contract Info/].map((name) =>
      dialog.getByRole("button", { name })
    );
    expect(saveUnit).toBeDisabled();
    expect(saveContract).toBeDisabled();
    fill(dialog.getByLabelText("Unit Name"), "a1x");
    fill(dialog.getByLabelText("Dimensions"), "40 X 12");
    await page.user.click(saveUnit);
    expect(await screen.findByText("Unit name updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROPERTIES}/units/1`)).toEqual([
      expect.objectContaining({ unitNumber: "A1X", dimensions: "40 X 12" }),
    ]);
    fill(dialog.getByLabelText("Tenant Name *"), "New name");
    fill(dialog.getByLabelText("Start Date *"), "2026-01-06");
    fill(dialog.getByLabelText("Guarantee Amount"), "700");
    fill(dialog.getByLabelText("Guarantee Period"), "4 MONTHS");
    await page.user.click(dialog.getByRole("switch", { name: "Internal Lease" }));
    const share = dialog.getByRole("combobox", { name: "Share with Company" });
    expect(await optionsOf(page, share)).toEqual(["No sharing", "Company One", "Sister Co"]);
    await choose(page, share, "Sister Co");
    await page.user.click(saveContract);
    expect(await screen.findByText("Rent already posted")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROPERTIES}/contracts/1/info`)).toEqual([
      expect.objectContaining({
        tenantName: "New name",
        startDate: "2026-01-06",
        guaranteeAmount: "700",
        guaranteePeriod: "4 MONTHS",
        isInternal: true,
        linkedCompanyId: 8,
      }),
    ]);
  });

  it("changes the rent from next month, or from this one", async () => {
    const { page } = openRentals();
    const dialog = await openUnit(page, "A1", "Modify Rent");
    const amount = dialog.getByLabelText("New Rental Amount (USD) *");
    fill(amount, "250");
    await page.user.click(dialog.getByRole("button", { name: "Save New Amount" }));
    expect(await screen.findByText("Rental amount updated")).toBeInTheDocument();
    await waitFor(() => expect(amount).toHaveValue(""));
    fill(amount, "260");
    await page.user.click(dialog.getByRole("radio", { name: "Current Month" }));
    await page.user.click(dialog.getByRole("button", { name: "Save New Amount" }));
    await waitFor(() => expect(page.sent("PATCH", `${PROPERTIES}/contracts/1/rent`)).toHaveLength(2));
    expect(page.sent("PATCH", `${PROPERTIES}/contracts/1/rent`)).toEqual([
      expect.objectContaining({ newAmount: "250", effectiveFrom: "next" }),
      expect.objectContaining({ newAmount: "260", effectiveFrom: "current" }),
    ]);
  });

  it("ends a contract and refunds the rest of the guarantee from the rent cashbox", async () => {
    const { page } = openRentals({
      units: [unit(1, "A1", { contract: contract(1, { guaranteePostedAmount: "100.00" }) })],
    });
    const dialog = await openUnit(page, "A1", "End Contract");
    fill(dialog.getByLabelText("End Date *"), "2026-06-30");
    fill(dialog.getByLabelText("Notes"), "Moved out");
    await page.user.click(dialog.getByRole("checkbox", { name: /Refund \$500 now/ }));
    expect(dialog.getByLabelText("Cash account (paid out from)")).toHaveTextContent("Rent cashbox");
    fill(dialog.getByLabelText("Refund amount"), "450.25");
    fill(dialog.getByLabelText("Notes (optional)"), "Bank transfer");
    await page.user.click(dialog.getByRole("button", { name: "End Contract & Refund Guarantee" }));
    const review = await screen.findByRole("alertdialog");
    expect(review).toHaveTextContent("Pay from account #72.");
    await answer(page, "Confirm end of contract");
    expect(await screen.findByText(/Guarantee refund of \$450.25 recorded/)).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts/1/end`)).toEqual([
      expect.objectContaining({
        endDate: "2026-06-30",
        notes: "Moved out",
        refundGuarantee: true,
        refundAmount: "450.25",
        refundCashAccountId: 72,
        refundNotes: "Bank transfer",
      }),
    ]);
  });
});

describe("restricted roles", () => {
  it("lets a view-only role read but not change a unit", async () => {
    const { page } = openRentals({ role: "View Only" });
    const dialog = await openUnit(page, "A1", "Statement");
    for (const name of ["Edit Info", "Modify Rent", "Guarantee", "End Contract"])
      expect(dialog.getByRole("tab", { name })).toBeDisabled();
    expect(dialog.queryByPlaceholderText(/Add a note that will appear/)).toBeNull();
  });

  it("shows a shared shop without its owner's controls", async () => {
    const { page } = openRentals({
      module: "ERP",
      units: [unit(5, "S1", { unitType: "SHOP", isShared: true, ownerCompanyName: "Sister Co" })],
    });
    const dialog = await openUnit(page, "S1", "Statement");
    expect(dialog.getByText("Shared from Sister Co")).toBeInTheDocument();
    expect(dialog.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Payment", "Statement"]);
  });

  it("shows an internal lease of another module as reference only", async () => {
    const { page } = openRentals({
      units: [unit(6, "F1", { isInternalLeaseProjection: true, sourceModule: "FACTORY", sourceCompanyId: 1 })],
      api: (api) =>
        api.get(`${FACTORY}/units/6/detail`, {
          contract: contract(6, { tenantName: "Factory shop" }),
          ledger: [],
          postedPayments: [],
          scheduledPayments: [],
          guaranteePayments: [],
          pastContracts: [],
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Manage F1" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText(/Manage rent, payments and accounting from Factory Rentals/)).toBeInTheDocument();
    expect(dialog.getByText("Internal Factory lease · read only")).toBeInTheDocument();
    expect(dialog.queryByRole("tab")).toBeNull();
    expect(screen.getByTestId("properties-factory-internal-lease-note")).toBeInTheDocument();
  });

  it("keeps a vacant shared unit read-only", async () => {
    const { page } = openRentals({ units: [unit(7, "V1", { contract: null, isShared: true })] });
    await page.user.click(await screen.findByRole("button", { name: "Manage V1" }));
    expect(await screen.findByText("This is a read-only shared unit.")).toBeInTheDocument();
  });
});
