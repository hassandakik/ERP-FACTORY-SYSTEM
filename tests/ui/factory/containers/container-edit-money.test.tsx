/**
 * Factory Containers — the money half of the Edit Container dialog: accounts,
 * payer of the freight, exchange rates, and the stored other-charge lines that
 * a save replaces.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { expandAtlas, openContainers, pick } from "./containerFixtures";

const CHARGES = "/api/factory/containers/:id/other-charges";
const SYNC = "/api/factory/containers/:id/other-charges/sync";

function openEdit(extra?: (api: FakeApi) => void) {
  return openContainers({
    api: (api) => {
      api.patch("/api/factory/containers/:id", ({ params }) => ({ id: Number(params.id) }));
      api.post(SYNC, { success: true });
      extra?.(api);
    },
  });
}

async function editContainer(page: RenderedPage, number: string) {
  await expandAtlas(page);
  const row = screen.getByRole("button", { name: number }).closest("tr") as HTMLElement;
  await page.user.click(within(row).getByRole("button", { name: "Edit container" }));
  const dialog = await screen.findByRole("dialog", { name: "Edit Container" });
  await waitFor(() => expect(within(dialog).getByTestId("input-container-number")).toHaveValue(number));
  return dialog;
}

async function retype(page: RenderedPage, dialog: HTMLElement, testId: string, value: string) {
  await page.user.clear(within(dialog).getByTestId(testId));
  await page.user.type(within(dialog).getByTestId(testId), value);
}

describe("Editing a container's money", () => {
  it("sends the chosen accounts, currencies and the account that paid the freight", async () => {
    const page = openEdit();
    const dialog = await editContainer(page, "MSKU-001");
    await retype(page, dialog, "input-container-number", "MSKU-001A");
    fireEvent.change(within(dialog).getByLabelText("Arrival Date"), { target: { value: "2026-11-05" } });
    await retype(page, dialog, "input-container-rate", "0.6");
    await retype(page, dialog, "input-container-commission", "250");
    await pick(page, within(dialog).getByTestId("select-commission-currency"), "EUR");
    await pick(page, within(dialog).getByTestId("select-commission-account"), "Port Charges");
    await retype(page, dialog, "input-container-freight", "900");
    await pick(page, within(dialog).getByTestId("select-freight-currency"), "GBP");
    await pick(page, within(dialog).getByTestId("select-freight-account"), "Port Charges");
    await page.user.click(within(dialog).getByRole("button", { name: "Own Account" }));
    await pick(page, within(dialog).getByTestId("select-freight-own-account"), "Freight Payable");
    await page.user.click(within(dialog).getByRole("button", { name: "Add Line" }));
    await page.user.type(within(dialog).getByTestId("input-other-charge-amount-0"), "12");
    await pick(page, within(dialog).getByTestId("select-other-charge-account-0"), "Port Charges");

    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Commission linked.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/containers/1")).toEqual([
      {
        containerNumber: "MSKU-001A",
        origin: "Italy",
        arrivalDate: "2026-11-05",
        notes: "",
        status: "PENDING",
        ratePerKg: "0.6",
        commissionAmount: "250",
        commissionCurrencyCode: "EUR",
        commissionAccountId: 502,
        commissionSupplierId: 9,
        commissionNotes: "Agent fee",
        freight: "900",
        freightCurrencyCode: "GBP",
        freightAccountId: 502,
        freightPaidBy: "own",
        freightOwnAccountId: 501,
        freightSupplierId: null,
        otherCharges: "12",
        otherChargesAccountId: 502,
        otherChargesCurrencyCode: "USD",
      },
    ]);
    expect(page.sent("POST", SYNC)).toEqual([
      { charges: [{ description: "Other Charge", amount: "12", currencyCode: "USD", ledgerAccountId: 502 }] },
    ]);
  });

  it("sends the freight supplier, and clears supplier and broker when set to None", async () => {
    const page = openEdit();
    const dialog = await editContainer(page, "MSKU-001");
    await pick(page, within(dialog).getByTestId("select-container-freight-supplier"), "Atlas Textiles");
    await pick(page, within(dialog).getByTestId("select-container-supplier"), "None");
    await pick(page, within(dialog).getByTestId("select-container-broker"), "Bravo Brokers");
    await pick(page, within(dialog).getByTestId("select-container-broker"), "None");
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container saved")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/containers/1")).toEqual([
      expect.objectContaining({
        supplierId: null,
        commissionSupplierId: null,
        commissionAccountId: null,
        freightSupplierId: 7,
        freightOwnAccountId: null,
      }),
    ]);
  });

  it("keeps the stored other-charge lines in a save that does not touch them", async () => {
    const page = openEdit((api) =>
      api.get(CHARGES, [
        { id: 1, amount: "75.50", currencyCode: null, ledgerAccountId: 502, description: "Port handling" },
        { id: 2, amount: "20.00", currencyCode: "USD", ledgerAccountId: null, description: null },
      ])
    );
    const dialog = await editContainer(page, "MSKU-002");
    expect(await within(dialog).findByTestId("input-other-charge-amount-1")).toHaveValue("20");
    expect(within(dialog).getByText("Additional EUR 75.5")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container updated.")).toBeInTheDocument();
    expect(page.sent("POST", SYNC)).toEqual([
      {
        charges: [
          { description: "Port handling", amount: "75.5", currencyCode: "EUR", ledgerAccountId: 502 },
          { description: "Other Charge", amount: "20", currencyCode: "USD", ledgerAccountId: null },
        ],
      },
    ]);
  });

  it("keeps an older container's charge total that has no lines behind it", async () => {
    const page = openEdit((api) => api.get(CHARGES, []));
    const dialog = await editContainer(page, "MSKU-002");
    const update = within(dialog).getByRole("button", { name: "Update" });
    await waitFor(() => expect(update).toBeEnabled());
    await page.user.click(update);
    expect(await screen.findByText("Container updated.")).toBeInTheDocument();
    const [sent] = page.sent("PATCH", "/api/factory/containers/:id");
    expect(Number((sent as { otherCharges: string }).otherCharges)).toBe(50);
    expect(sent).not.toHaveProperty("otherChargesCurrencyCode");
    expect(page.sent("POST", SYNC)).toEqual([]);
  });

  it("sets the total to zero when every stored line is removed", async () => {
    const page = openEdit((api) =>
      api.get(CHARGES, [{ id: 1, amount: "50", currencyCode: "EUR", ledgerAccountId: 502, description: "Port" }])
    );
    const dialog = await editContainer(page, "MSKU-002");
    await page.user.click(await within(dialog).findByTestId("button-remove-other-charge-0"));
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("Container updated.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/containers/:id")).toEqual([expect.objectContaining({ otherCharges: "0" })]);
    expect(page.sent("POST", SYNC)).toEqual([{ charges: [] }]);
  });

  it("cannot be saved when the stored other charges did not load, so they are not wiped", async () => {
    const page = openEdit((api) => api.get(CHARGES, respond(500, { message: "Database is busy" })));
    const dialog = await editContainer(page, "MSKU-001");
    expect(await screen.findByText("Database is busy")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Update" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("saves nothing when a new currency has no exchange rate, and USD needs none", async () => {
    const page = openEdit((api) =>
      api.get("/api/factory/fx-rates/EUR/2026-11-02", respond(404, { message: "No EUR rate for 2026-11-02" }))
    );
    const dialog = await editContainer(page, "MSKU-001");
    await pick(page, within(dialog).getByTestId("select-container-currency"), "EUR");
    await waitFor(() => expect(within(dialog).getByTestId("input-container-fx-rate")).toHaveValue(""));
    await page.user.click(within(dialog).getByRole("button", { name: "Update" }));
    expect(await screen.findByText("No EUR rate for 2026-11-02")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await pick(page, within(dialog).getByTestId("select-container-currency"), "USD");
    await waitFor(() => expect(within(dialog).getByTestId("input-container-fx-rate")).toHaveValue("1"));
  });

  it("restores the container's own rate when the original currency is chosen again", async () => {
    const page = openEdit((api) => api.get("/api/factory/fx-rates/latest/GBP", { rate: 1.3, saved: true }));
    const dialog = await editContainer(page, "MSKU-002");
    await pick(page, within(dialog).getByTestId("select-container-currency"), "GBP");
    await waitFor(() => expect(within(dialog).getByTestId("input-container-fx-rate")).toHaveValue("1.3"));
    await pick(page, within(dialog).getByTestId("select-container-currency"), "EUR");
    await waitFor(() => expect(within(dialog).getByTestId("input-container-fx-rate")).toHaveValue("1.1"));
    await page.user.click(within(dialog).getByRole("button", { name: "Switch to Manual" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Switch to Auto" }));
    expect(within(dialog).getByTestId("input-container-fx-rate")).toHaveValue("1.1");
  });

  it("closes with Escape and forgets what was typed", async () => {
    const page = openEdit();
    const dialog = await editContainer(page, "MSKU-001");
    await retype(page, dialog, "input-container-total-kg", "5");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-edit-container-1"));
    expect(await screen.findByTestId("input-container-total-kg")).toHaveValue("20000");
    expect(page.writes()).toEqual([]);
  });
});
