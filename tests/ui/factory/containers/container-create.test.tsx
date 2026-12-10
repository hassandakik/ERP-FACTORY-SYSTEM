/**
 * Add Factory Container page (/factory/containers/new): the exact POST, the
 * other-charge sync, FX gating, the running container total and Create Only.
 */
import React from "react";
import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import FactoryContainerCreate from "@/pages/factory/container-create/FactoryContainerCreate";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { ATLAS, BROKER, FREIGHT_ACCOUNT, LINKED } from "./containerFixtures";

function openCreate(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<FactoryContainerCreate />, {
    appMode: "factory",
    route: "/factory/containers/new",
    ...options,
    api: (api) => {
      api.get("/api/factory/suppliers", [ATLAS, BROKER, LINKED]);
      api.get("/api/ledger-accounts", [FREIGHT_ACCOUNT]);
      api.post("/api/factory/containers", ({ body }) => ({ id: 41, ...(body as object) }));
      api.post("/api/factory/containers/:id/other-charges/sync", { success: true });
      api.get("/api/factory/fx-rates/latest/EUR", { rate: 1.1 });
      api.get("/api/factory/fx-rates/latest/GBP", { rate: 1.25, date: "2026-12-01" });
      options.api?.(api);
    },
  });
}

async function choose(page: RenderedPage, trigger: string, option: string) {
  await page.user.click(screen.getByRole("combobox", { name: trigger }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

const BASE_PAYLOAD = {
  containerNumber: "CNTR-77",
  supplierId: null,
  notes: null,
  status: "PENDING",
  currencyCode: "USD",
  fxRateToUsd: "1",
  fxRateSource: "auto",
  totalKg: null,
  ratePerKg: null,
  commissionAmount: "0",
  commissionCurrencyCode: "USD",
  commissionSupplierId: null,
  commissionNotes: null,
  freight: "0",
  freightCurrencyCode: "USD",
  freightAccountId: null,
  otherCharges: "0",
  otherChargesAccountId: null,
};

describe("Add Factory Container", () => {
  it("creates a USD container with only the number and returns to the list", async () => {
    const page = openCreate();
    const create = screen.getByRole("button", { name: "Create Container" });
    expect(create).toBeDisabled();
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    await page.user.click(create);
    expect(await screen.findByText("Container created successfully.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/containers")).toEqual([BASE_PAYLOAD]);
    expect(page.api.callsTo("POST", "/api/factory/containers/41/other-charges/sync")).toEqual([]);
    expect(page.path()).toBe("/factory/containers");
  });

  it("posts a EUR container with a linked broker, commission, freight and charges", async () => {
    const page = openCreate();
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    await page.user.type(screen.getByPlaceholderText("Additional notes"), "Second hand cotton");
    await choose(page, "Purchase Supplier", "Linked Mills (linked)");
    expect(screen.getByText("Linked Broker:")).toHaveTextContent("Linked Broker: Bravo Brokers");

    await choose(page, "Currency", "EUR");
    expect(await screen.findByText(/1 EUR = 1\.1 USD \(auto rate/)).toBeInTheDocument();
    await page.user.type(screen.getByPlaceholderText("0.000"), "12000");
    await page.user.type(screen.getByPlaceholderText("0.0000000"), "0.5");

    const [commission, freight] = screen.getAllByPlaceholderText("0.00");
    await page.user.type(commission, "250");
    expect(screen.getByText("1 EUR = 1.1 USD (using container rate)")).toBeInTheDocument();
    expect(screen.getByText(/A commission account for/)).toHaveTextContent("Bravo Brokers");
    await page.user.type(screen.getByPlaceholderText("e.g. Commission for container facilitation"), "Bravo fee");
    await page.user.type(freight, "800");
    await choose(page, "Freight Currency", "USD");

    expect(screen.getByText('No other charges. Click "Add Line" to add one.')).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Add Line" }));
    await page.user.type(screen.getByRole("textbox", { name: "Other charge amount" }), "60");
    await page.user.click(screen.getByRole("button", { name: "Add Line" }));
    await page.user.click(screen.getAllByRole("button", { name: "Remove other charge" })[1]);

    // Container total: goods + commission + charges in EUR, freight in USD.
    const total = screen.getByText("Container Total").parentElement as HTMLElement;
    expect(total).toHaveTextContent("Container TotalEUR6,310USD800");

    await page.user.click(screen.getByRole("button", { name: "Create Container" }));
    expect(
      await screen.findByText("Container created and commission account set up automatically.")
    ).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/containers")).toEqual([
      {
        ...BASE_PAYLOAD,
        supplierId: 11,
        notes: "Second hand cotton",
        currencyCode: "EUR",
        fxRateToUsd: "1.1",
        totalKg: "12000",
        ratePerKg: "0.5",
        commissionAmount: "250",
        commissionCurrencyCode: "EUR",
        commissionSupplierId: 9,
        commissionNotes: "Bravo fee",
        freight: "800",
        freightCurrencyCode: "USD",
      },
    ]);
    expect(page.sent("POST", "/api/factory/containers/41/other-charges/sync")).toEqual([
      { charges: [{ description: "Other Charge", amount: "60", currencyCode: "EUR", ledgerAccountId: null }] },
    ]);
  });

  it("fetches a separate rate for a commission in a third currency", async () => {
    const page = openCreate();
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    await choose(page, "Currency", "EUR");
    await page.user.type(screen.getAllByPlaceholderText("0.00")[0], "100");
    await choose(page, "Commission Currency", "GBP");
    expect(await screen.findByText("1 GBP = 1.25 USD · 2026-12-01")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Container" })).toBeEnabled();
  });

  it("blocks creation while a needed exchange rate is missing", async () => {
    const page = openCreate({
      api: (api) => {
        api.get("/api/factory/fx-rates/latest/AUD", respond(404, { message: "none" }));
        api.get("/api/factory/fx-rates/latest/LBP", respond(404, { message: "none" }));
      },
    });
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    await page.user.type(screen.getAllByPlaceholderText("0.00")[0], "100");
    await choose(page, "Commission Currency", "LBP");
    expect(
      await screen.findByText("No LBP/USD rate available — container creation blocked until resolved.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Container" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Create Container" }));
    expect(page.writes()).toEqual([]);
  });

  it("shows the server's refusal and stays on the page", async () => {
    const page = openCreate({
      api: (api) => api.post("/api/factory/containers", respond(409, { message: "Container number already used" })),
    });
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    await page.user.click(screen.getByRole("button", { name: "Create Container" }));
    expect(await screen.findByText("Container number already used")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/containers/new");
  });

  it("cancels back to the containers list", async () => {
    const page = openCreate();
    const actions = screen.getByTestId("container-create-actions");
    await page.user.click(within(actions).getByRole("button", { name: "Cancel" }));
    expect(page.path()).toBe("/factory/containers");
    expect(page.writes()).toEqual([]);
  });

  it("does not let Create Only users create containers", async () => {
    const page = openCreate({ role: "Create Only" });
    await page.user.type(screen.getByPlaceholderText("e.g., CNTR-2024-001"), "CNTR-77");
    const create = screen.getByRole("button", { name: "Create Container" });
    expect(create).toBeDisabled();
    expect(create).toHaveAttribute("title", "Your role cannot create factory containers.");
    expect(page.writes()).toEqual([]);
  });
});
