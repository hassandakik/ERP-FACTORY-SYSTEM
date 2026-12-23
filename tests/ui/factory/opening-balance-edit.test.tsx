/** Correcting or removing one raw-stock opening balance. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route } from "wouter";
import FactoryOpeningBalanceEdit from "@/pages/factory/opening-balance-edit/FactoryOpeningBalanceEdit";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const URL = "/api/factory/raw-stock/opening-balance/9";
const RECORD = {
  id: 9,
  containerId: 30,
  receivedKg: "1000",
  usedKg: "400",
  remainingKg: "600",
  costPerKg: "2",
  costPerKgUsd: "2.2",
  containerNumber: "OB-30",
  currencyCode: "EUR",
  fxRateToUsd: "1.1",
  notes: null,
  supplierId: 3,
  supplierName: "Atlas",
};
const open = (options: RenderPageOptions = {}) =>
  renderPage(<Route path="/factory/opening-balance/:id" component={FactoryOpeningBalanceEdit} />, {
    appMode: "factory",
    route: "/factory/opening-balance/9",
    ...options,
    api: (api) => {
      api.get(URL, RECORD);
      api.get("/api/factory/suppliers", [
        { id: 3, name: "Atlas", parentId: null },
        { id: 4, name: "Atlas North", parentId: 3 },
      ]);
      options.api?.(api);
    },
  });

describe("Opening balance", () => {
  it("clears the old exchange rate when the cost becomes dollars, and reads the saved record again", async () => {
    let answer: object = respond(400, { message: "Received KG must be positive" });
    const page = open({ api: (api) => api.patch(URL, () => answer) });
    expect(await screen.findByText("OB-30")).toBeInTheDocument();
    expect(screen.getByText("$2.2000/kg")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Received (kg)"), { target: { value: "300" } });
    expect(screen.getByTestId("text-remaining-kg")).toHaveTextContent(/^0$/);
    fireEvent.change(screen.getByLabelText("Received (kg)"), { target: { value: "900" } });
    fireEvent.change(screen.getByLabelText("Cost / kg (EUR)"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("FX Rate to USD"), { target: { value: "1.2" } });
    await page.user.type(screen.getByLabelText("Notes"), "Counted");
    await page.user.click(screen.getByRole("combobox", { name: "Currency" }));
    await page.user.click(await screen.findByRole("option", { name: "USD" }));
    expect(screen.getByLabelText("FX Rate to USD")).toHaveValue("1");
    await page.user.click(screen.getByRole("combobox", { name: "Supplier" }));
    await page.user.click(await screen.findByRole("option", { name: "Atlas North (sub)" }));
    await page.user.click(screen.getByTestId("button-save"));
    expect(await screen.findByText("Received KG must be positive")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-save"));
    expect(await screen.findByText("Opening balance updated successfully.")).toBeInTheDocument();
    expect(page.sent("PATCH", URL).at(-1)).toEqual({
      receivedKg: "900",
      costPerKg: "3",
      currencyCode: "USD",
      fxRateToUsd: "1",
      notes: "Counted",
      supplierId: 4,
    });
    await waitFor(() => expect(page.api.callsTo("GET", URL).length).toBeGreaterThan(1));
  });

  it("takes a supplier that is not in the list", async () => {
    const page = open({ api: (api) => api.patch(URL, {}) });
    await page.user.click(await screen.findByRole("combobox", { name: "Supplier" }));
    await page.user.click(await screen.findByRole("option", { name: "Enter manually below" }));
    fireEvent.change(screen.getByLabelText("Supplier name"), { target: { value: "Cyprus" } });
    await page.user.click(screen.getByTestId("button-save"));
    await waitFor(() => expect(page.sent("PATCH", URL)[0]).toMatchObject({ supplierName: "Cyprus" }));
  });

  it("removes the entry after confirming, and stays when that is refused", async () => {
    let answer: object = respond(400, { message: "Not an opening balance" });
    const page = open({ api: (api) => api.delete(URL, () => answer) });
    await page.user.click(await screen.findByTestId("button-delete"));
    await page.user.click(await screen.findByTestId("button-delete-cancel"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete"));
    await page.user.click(await screen.findByTestId("button-delete-confirm"));
    expect(await screen.findByText("Not an opening balance")).toBeInTheDocument();
    answer = {};
    fireEvent.click(screen.getByTestId("button-delete"));
    await page.user.click(await screen.findByTestId("button-delete-confirm"));
    expect(await screen.findByText(/Opening balance removed/)).toBeInTheDocument();
    expect(page.path()).toBe("/factory/raw-materials");
  });

  it("tells a missing record from one that could not be read", async () => {
    let answer: object = respond(500, { message: "Busy" });
    const page = open({ api: (api) => api.get(URL, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = respond(404, { message: "Gone" });
    await page.user.click(retry);
    expect(await screen.findByText("Record not found", {}, { timeout: 5000 })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back to Raw Materials" }));
    expect(page.path()).toBe("/factory/raw-materials");
  });
});
