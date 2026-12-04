/**
 * Factory Containers — the Edit Container dialog: only changed goods fields are
 * PATCHed, other charge lines are synced, FX confirmation, and validation.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { openContainers, type ContainerRow } from "./containerFixtures";

async function editContainer(page: RenderedPage, number: string) {
  await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
  await page.user.click(await screen.findByTestId("row-supplier-group-Atlas Textiles"));
  const row = screen.getByRole("button", { name: number }).closest("tr") as HTMLElement;
  await page.user.click(within(row).getByRole("button", { name: "Edit container" }));
  return screen.findByRole("dialog", { name: "Edit Container" });
}

async function choose(page: RenderedPage, dialog: HTMLElement, trigger: string, option: string) {
  await page.user.click(within(dialog).getByRole("combobox", { name: trigger }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

const KEPT_FIELDS = {
  containerNumber: "MSKU-001",
  origin: "Italy",
  arrivalDate: "2026-11-02",
  notes: "",
  status: "PENDING",
  commissionAmount: "300",
  commissionCurrencyCode: "USD",
  commissionAccountId: 501,
  commissionSupplierId: 9,
  commissionNotes: "Agent fee",
  freight: "1200",
  freightCurrencyCode: "USD",
  freightAccountId: 501,
  freightPaidBy: "supplier",
  freightSupplierId: null,
  freightOwnAccountId: null,
};

function patchApi(updated: Partial<ContainerRow> = {}) {
  return (api: FakeApi) => {
    api.patch("/api/factory/containers/:id", ({ params }) => ({ id: Number(params.id), ...updated }));
    api.post("/api/factory/containers/:id/other-charges/sync", { success: true });
  };
}

describe("Editing a factory container", () => {
  it("PATCHes only the changed weight and syncs the new other charge line", async () => {
    const page = openContainers({ api: patchApi() });
    const dialog = await editContainer(page, "MSKU-001");
    const kg = within(dialog).getByTestId("input-container-total-kg");
    expect(kg).toHaveValue("20000");
    expect(within(dialog).getByTestId("text-edit-container-value-preview")).toHaveTextContent(
      "Estimated total value$10,000.00(0.5 × 20,000 kg)"
    );

    await page.user.clear(kg);
    await page.user.type(kg, "21000");
    expect(within(dialog).getByTestId("text-edit-container-value-preview")).toHaveTextContent("$10,500.00");

    await page.user.click(within(dialog).getByRole("button", { name: "Add Line" }));
    await page.user.type(within(dialog).getByTestId("input-other-charge-amount-0"), "40");
    await page.user.type(within(dialog).getByTestId("input-other-charge-narration-0"), "Crane");
    await page.user.click(within(dialog).getByRole("button", { name: "Add Line" }));
    await page.user.type(within(dialog).getByTestId("input-other-charge-amount-1"), "15");
    await page.user.click(within(dialog).getAllByRole("combobox", { name: "Other charge currency" })[1]);
    await page.user.click(await screen.findByRole("option", { name: "EUR" }));
    expect(within(dialog).getByText("Additional USD 40")).toBeInTheDocument();
    expect(within(dialog).getByText("Additional EUR 15")).toBeInTheDocument();
    await page.user.click(within(dialog).getAllByRole("button", { name: "Remove other charge" })[1]);

    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Commission linked.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/containers/1")).toEqual([
      {
        ...KEPT_FIELDS,
        totalKg: "21000",
        otherCharges: "40",
        otherChargesAccountId: null,
        otherChargesCurrencyCode: "USD",
      },
    ]);
    expect(page.sent("POST", "/api/factory/containers/1/other-charges/sync")).toEqual([
      { charges: [{ description: "Crane", amount: "40", currencyCode: "USD", ledgerAccountId: null }] },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("confirms a suggested dated FX quote before switching the currency", async () => {
    const page = openContainers({
      api: (api) => {
        patchApi()(api);
        api.get("/api/factory/fx-rates/EUR/2026-11-02", { rate: 1.08, saved: false, effectiveDate: "2026-11-02" });
        api.post("/api/factory/fx-rates/fetched", { success: true });
      },
    });
    const dialog = await editContainer(page, "MSKU-001");
    await choose(page, dialog, "Currency", "EUR");
    expect(await within(dialog).findByTestId("container-auto-fx-suggestion")).toBeInTheDocument();
    expect(within(dialog).getByText("FX Rate (Auto — 2026-11-02)")).toBeInTheDocument();
    const preview = within(dialog).getByTestId("text-edit-container-value-preview");
    expect(preview).toHaveTextContent("€10,000.00 EUR");
    expect(preview).toHaveTextContent("$10,800.00 USD");

    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container saved")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/fx-rates/fetched")).toEqual([{ currencyCode: "EUR", date: "2026-11-02" }]);
    expect(page.sent("PATCH", "/api/factory/containers/1")).toEqual([
      {
        ...KEPT_FIELDS,
        currencyCode: "EUR",
        otherCharges: "0",
        otherChargesAccountId: null,
        otherChargesCurrencyCode: null,
      },
    ]);
  });

  it("keeps a manual FX rate for a EUR container", async () => {
    const page = openContainers({ api: patchApi() });
    const dialog = await editContainer(page, "MSKU-002");
    expect(within(dialog).getByText(/1 EUR = 1\.1 USD/)).toHaveTextContent(
      "1 EUR = 1.1 USD · 1 USD = 0.91 EUR · Rate/Kg ≈ 0.44 USD"
    );
    await page.user.click(within(dialog).getByRole("button", { name: "Switch to Manual" }));
    const fx = within(dialog).getByTestId("input-container-fx-rate");
    await page.user.clear(fx);
    await page.user.type(fx, "1.2");
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container updated.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/containers/2")).toEqual([
      expect.objectContaining({ fxRateSource: "manual", fxRateToUsd: "1.2", otherCharges: "50" }),
    ]);
    const body = page.sent("PATCH", "/api/factory/containers/2")[0] as Record<string, unknown>;
    expect(body).not.toHaveProperty("currencyCode");
    expect(body).not.toHaveProperty("totalKg");
  });

  it("refuses own-account freight without the paying account and sends nothing", async () => {
    const page = openContainers({ api: patchApi() });
    const dialog = await editContainer(page, "MSKU-001");
    await page.user.click(within(dialog).getByRole("button", { name: "Own Account" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Select the account that paid the freight.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.click(within(dialog).getByRole("button", { name: "By Supplier" }));
    await choose(page, dialog, "Freight Supplier (required)", "Atlas Textiles");
    const number = within(dialog).getByTestId("input-container-number");
    await page.user.clear(number);
    expect(within(dialog).getByRole("button", { name: "Update" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("blocks saving when the chosen broker does not own the linked supplier", async () => {
    const page = openContainers({ api: patchApi() });
    const dialog = await editContainer(page, "MSKU-001");
    await choose(page, dialog, "Purchase Supplier", "Linked Mills (linked)");
    expect(within(dialog).getByText("Linked to Broker:")).toHaveTextContent("Linked to Broker: Bravo Brokers");
    await choose(page, dialog, "Broker / Commission To", "Atlas Textiles");
    expect(within(dialog).getByText(/This supplier belongs to/)).toHaveTextContent(
      "This supplier belongs to Bravo Brokers. Commission will be assigned to the explicitly selected recipient."
    );
    expect(within(dialog).getByRole("button", { name: "Update" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("shows the server's message when the update fails", async () => {
    const page = openContainers({
      api: (api) => api.patch("/api/factory/containers/:id", respond(422, { message: "Container is locked" })),
    });
    const dialog = await editContainer(page, "MSKU-001");
    await choose(page, dialog, "Status", "In Transit");
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container is locked")).toBeInTheDocument();
    expect(page.api.callsTo("POST", "/api/factory/containers/1/other-charges/sync")).toEqual([]);
  });
});
